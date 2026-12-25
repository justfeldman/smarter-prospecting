"""The City of Mississauga's open Business Directory.

Businesses choose to be listed, so it is not complete. Terms of use, which allow any lawful use:
https://www.arcgis.com/sharing/rest/content/items/961c790805c14d8da258ec91bf4117e3/data
"""

from collections.abc import Iterator
from typing import Any

import httpx
from pydantic import BaseModel

from smarter_research.collectors.base import SourceUnavailable
from smarter_research.names import core_name

NAME = "Mississauga Business Directory 2025"
LAYER = (
    "https://services6.arcgis.com/hM5ymMLbxIyWTjn2/arcgis/rest/services/"
    "2025_Mississauga_Business_Directory/FeatureServer/0/query"
)
PAGE = 2000
# E-mail addresses are published too, but are often personal, so they are not collected.
FIELDS = (
    "BusinessName,EmplRange,NAICSCode,NAICSDescription,BusinessPhone,WebAddress,"
    "StreetAddress,UnitNo,PostalCode"
)


class DirectoryBusiness(BaseModel):
    match_key: str
    naics_code: int
    name: str
    naics_description: str
    employee_range: str | None
    min_employees: int | None
    address: str
    phone: str | None
    website: str | None
    location_count: int = 1


def fetch(client: httpx.Client | None = None) -> list[DirectoryBusiness]:
    client = client or httpx.Client(timeout=30)
    return merge_locations(b for row in _rows(client) if (b := _parse(row)))


def _rows(client: httpx.Client) -> Iterator[dict[str, Any]]:
    offset = 0
    while True:
        params: dict[str, str | int] = {
            "where": "1=1",
            "outFields": FIELDS,
            "returnGeometry": "false",
            "orderByFields": "OBJECTID",
            "resultOffset": offset,
            "resultRecordCount": PAGE,
            "f": "json",
        }
        try:
            response = client.get(LAYER, params=params)
            response.raise_for_status()
            data = response.json()
            features = data["features"]
        except (httpx.HTTPError, ValueError, KeyError) as error:
            raise SourceUnavailable(f"{NAME} could not be read") from error
        yield from (feature["attributes"] for feature in features)
        offset += len(features)
        if not features or not data.get("exceededTransferLimit"):
            return


def _parse(row: dict[str, Any]) -> DirectoryBusiness | None:
    def text(field: str) -> str | None:
        value = " ".join(str(row.get(field) or "").split())
        return value if value and value.upper() != "N/A" else None

    name, code = text("BusinessName"), row.get("NAICSCode")
    if not name or not code:
        return None
    size = text("EmplRange")
    first_number = size.split()[0] if size else ""
    street = (text("StreetAddress") or "").title()
    unit = text("UnitNo")
    address = ", ".join(
        part
        for part in (street, f"Unit {unit}" if unit else None, "Mississauga", text("PostalCode"))
        if part
    )
    return DirectoryBusiness(
        match_key=core_name(name),
        naics_code=int(code),
        name=name,
        naics_description=text("NAICSDescription") or "",
        employee_range=size,
        min_employees=int(first_number) if first_number.isdigit() else None,
        address=address,
        phone=text("BusinessPhone"),
        website=text("WebAddress"),
    )


def merge_locations(rows: Iterator[DirectoryBusiness]) -> list[DirectoryBusiness]:
    """The directory lists each location. Keep one entry per name, from the largest location."""
    merged: dict[tuple[str, int], DirectoryBusiness] = {}
    for row in rows:
        key = (row.match_key, row.naics_code)
        if (existing := merged.get(key)) is None:
            merged[key] = row
            continue
        larger, smaller = sorted((existing, row), key=lambda b: b.min_employees or 0, reverse=True)
        merged[key] = larger.model_copy(
            update={
                "website": larger.website or smaller.website,
                "phone": larger.phone or smaller.phone,
                "location_count": existing.location_count + 1,
            }
        )
    return list(merged.values())
