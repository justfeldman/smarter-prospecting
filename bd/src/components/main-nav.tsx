"use client";

import {
  BarChart3,
  Building2,
  Globe,
  Handshake,
  IdCard,
  ListTodo,
  Mail,
  Map,
  MapPin,
  Menu,
  MessageSquareText,
  Newspaper,
  Camera,
  Plug,
  Send,
  Sparkles,
  UserRound,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { READS_WEB } from "@/lib/environment";

const ITEMS = [
  { href: "/", label: "Map", icon: Map },
  { href: "/go", label: "To do", icon: ListTodo },
  { href: "/near", label: "Near me", icon: MapPin },
  { href: "/check-in", label: "Check in", icon: MessageSquareText },
  { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/instagram", label: "Instagram", icon: Camera },
  { href: "/linkedin", label: "LinkedIn", icon: IdCard },
  { href: "/outbound", label: "Outbound", icon: Send },
  { href: "/email", label: "Email", icon: Mail },
  { href: "/clients", label: "Clients", icon: Handshake },
  { href: "/ai", label: "AI", icon: Sparkles },
  { href: "/news", label: "News", icon: Newspaper },
  // These need the app itself: the preview cannot read the web or keep a key.
  ...(READS_WEB
    ? [
        { href: "/reader", label: "Web reader", icon: Globe },
        { href: "/connections", label: "Connections", icon: Plug },
        { href: "/team", label: "Team", icon: UserRound },
      ]
    : []),
];
/** What a phone shows without opening the menu. */
const FIRST = ["/near", "/go", "/check-in", "/"];

const tab =
  "flex h-14 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium -outline-offset-2";
const colour = (active: boolean) =>
  active ? "bg-nav-active text-white" : "text-nav-text hover:text-white";

/** Sidebar on desktop. On phones, tabs along the bottom and a menu for the rest. */
export function MainNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  if (pathname === "/sign-in" || pathname.startsWith("/join/")) return null;
  const isActive = (href: string) =>
    pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
  const rest = ITEMS.filter(({ href }) => !FIRST.includes(href));
  return (
    <nav
      aria-label="Main"
      className="relative shrink-0 bg-nav print:hidden pb-[env(safe-area-inset-bottom)] lg:w-48 lg:overflow-y-auto lg:px-3"
      onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
    >
      <p className="hidden h-16 items-center px-3 text-[15px] font-semibold text-white lg:flex">
        Prospect Map
      </p>
      <ul className="hidden flex-col gap-1 lg:flex">
        {ITEMS.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={isActive(href) ? "page" : undefined}
              className={`flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium -outline-offset-2 ${colour(isActive(href))}`}
            >
              <Icon aria-hidden className="size-[18px] shrink-0" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
      {open && (
        <ul
          id="more"
          className="absolute inset-x-0 bottom-full z-30 grid grid-cols-2 border-b border-nav-active bg-nav p-2 lg:hidden"
        >
          {rest.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive(href) ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`flex h-12 items-center gap-3 rounded-md px-3 font-medium -outline-offset-2 ${colour(isActive(href))}`}
              >
                <Icon aria-hidden className="size-[18px] shrink-0" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ul className="grid grid-cols-5 lg:hidden">
        {FIRST.map((first) => ITEMS.find(({ href }) => href === first)!).map(
          ({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive(href) ? "page" : undefined}
                onClick={() => setOpen(false)}
                className={`${tab} ${colour(isActive(href))}`}
              >
                <Icon aria-hidden className="size-[18px] shrink-0" />
                {label}
              </Link>
            </li>
          ),
        )}
        <li>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="more"
            onClick={() => setOpen(!open)}
            className={`${tab} ${colour(open || rest.some(({ href }) => isActive(href)))}`}
          >
            <Menu aria-hidden className="size-[18px] shrink-0" />
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
