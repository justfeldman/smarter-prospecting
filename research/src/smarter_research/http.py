"""Outbound HTTP for collectors.

Company websites are supplied by users, so every URL, redirects included, is checked
before connecting: public addresses on the standard ports only. Robots.txt is respected,
requests to one host are spaced out and responses are capped.
"""

import ipaddress
import os
import socket
import time
import urllib.request
from collections.abc import Callable
from urllib.parse import urljoin
from urllib.robotparser import RobotFileParser

import httpx

from smarter_research.collectors.base import SourceUnavailable

DEFAULT_USER_AGENT = "SmarterProspectingResearch/0.1"
# Some company sites send over 2 MB of HTML a page.
MAX_BYTES = 6_000_000
MAX_REDIRECTS = 5

Resolver = Callable[[str], list[str]]


class BlockedUrl(SourceUnavailable):
    """The URL points somewhere the engine must not go."""


def resolve(host: str) -> list[str]:
    return [str(info[4][0]) for info in socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)]


class PublicWebFetcher:
    def __init__(
        self,
        client: httpx.Client | None = None,
        resolver: Resolver = resolve,
        min_interval_seconds: float = 1.0,
    ) -> None:
        self.user_agent = os.environ.get("RESEARCH_USER_AGENT", DEFAULT_USER_AGENT)
        self._client = client or httpx.Client(timeout=10)
        self._resolver = resolver
        self._interval = min_interval_seconds
        self._last_request: dict[str, float] = {}
        self._robots: dict[str, RobotFileParser] = {}

    def get(self, url: str) -> httpx.Response:
        """Fetch a public page if robots.txt allows it."""
        return self._follow(url, check_robots=True)

    def _follow(self, url: str, *, check_robots: bool) -> httpx.Response:
        for _ in range(MAX_REDIRECTS + 1):
            self._check(httpx.URL(url))
            if check_robots and not self._robots_for(url).can_fetch(self.user_agent, url):
                raise SourceUnavailable(f"robots.txt does not allow {url}")
            response = self._request(url)
            if not response.is_redirect:
                return response
            url = urljoin(url, response.headers["location"])
        raise SourceUnavailable("Too many redirects")

    def _robots_for(self, url: str) -> RobotFileParser:
        parsed = httpx.URL(url)
        origin = f"{parsed.scheme}://{parsed.netloc.decode()}"
        if origin not in self._robots:
            rules = RobotFileParser()
            response = self._follow(f"{origin}/robots.txt", check_robots=False)
            if response.is_success:
                rules.parse(response.text.splitlines())
            elif response.is_client_error and response.status_code not in (401, 403, 429):
                rules.parse([])  # No rules published.
            else:
                raise SourceUnavailable(
                    f"{parsed.host} refused robots.txt (HTTP {response.status_code})"
                )
            self._robots[origin] = rules
        return self._robots[origin]

    def _request(self, url: str) -> httpx.Response:
        target = httpx.URL(url)
        address = self._check(target)
        self._wait_for(target.host)
        headers = {"User-Agent": self.user_agent, "Accept-Encoding": "gzip"}
        extensions = {}
        if address:
            # Connect to the address that was checked, so DNS cannot change in between.
            headers["Host"] = target.netloc.decode()
            extensions["sni_hostname"] = target.host
            target = target.copy_with(host=address)
        try:
            with self._client.stream(
                "GET", target, headers=headers, extensions=extensions, follow_redirects=False
            ) as response:
                body = bytearray()
                for chunk in response.iter_bytes():
                    body += chunk
                    if len(body) > MAX_BYTES:
                        raise SourceUnavailable("The response was too large")
                kept = {
                    k: v for k, v in response.headers.items() if k in ("content-type", "location")
                }
                # The request carries the address that answered, which a redirect may have changed.
                return httpx.Response(
                    response.status_code,
                    headers=kept,
                    content=bytes(body),
                    request=httpx.Request("GET", url),
                )
        except httpx.HTTPError as error:
            host = httpx.URL(url).host
            raise SourceUnavailable(f"Could not reach {host} ({type(error).__name__})") from error

    def _check(self, url: httpx.URL) -> str | None:
        """Return the address to connect to, or None when a proxy does the resolving."""
        if url.scheme not in ("http", "https") or url.port not in (None, 80, 443) or url.userinfo:
            raise BlockedUrl("Only ordinary public web addresses can be researched")
        try:
            addresses = [str(ipaddress.ip_address(url.host))]
        except ValueError:
            if "." not in url.host or url.host.endswith((".local", ".internal", ".localhost")):
                raise BlockedUrl(f"{url.host} is not a public website") from None
            try:
                addresses = self._resolver(url.host)
            except OSError:
                if self._uses_proxy(url):
                    return None
                raise SourceUnavailable(f"{url.host} could not be found") from None
        if not addresses or not all(ipaddress.ip_address(a).is_global for a in addresses):
            raise BlockedUrl(f"{url.host} is not a public website")
        return None if self._uses_proxy(url) else addresses[0]

    @staticmethod
    def _uses_proxy(url: httpx.URL) -> bool:
        return url.scheme in urllib.request.getproxies() and not urllib.request.proxy_bypass(
            url.host
        )

    def _wait_for(self, host: str) -> None:
        elapsed = time.monotonic() - self._last_request.get(host, float("-inf"))
        if elapsed < self._interval:
            time.sleep(self._interval - elapsed)
        self._last_request[host] = time.monotonic()
