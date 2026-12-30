"use client";

import {
  BarChart3,
  Building2,
  Globe,
  Handshake,
  IdCard,
  ListTodo,
  type LucideIcon,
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
import { type ReactNode, useState } from "react";
import { READS_WEB } from "@/lib/environment";

type Item = { href: string; label: string; icon: LucideIcon };

// The last of each needs the app itself: the preview cannot read the web or keep a key.
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Find",
    items: [
      { href: "/", label: "Map", icon: Map },
      { href: "/near", label: "Near me", icon: MapPin },
      { href: "/companies", label: "Companies", icon: Building2 },
      { href: "/contacts", label: "Contacts", icon: Users },
      { href: "/ai", label: "AI", icon: Sparkles },
      ...(READS_WEB
        ? [{ href: "/reader", label: "Web reader", icon: Globe }]
        : []),
    ],
  },
  {
    title: "Reach out",
    items: [
      { href: "/go", label: "To do", icon: ListTodo },
      { href: "/outbound", label: "Outbound", icon: Send },
      { href: "/email", label: "Email", icon: Mail },
      { href: "/linkedin", label: "LinkedIn", icon: IdCard },
      { href: "/instagram", label: "Instagram", icon: Camera },
      ...(READS_WEB
        ? [{ href: "/connections", label: "Connections", icon: Plug }]
        : []),
    ],
  },
  {
    title: "Results",
    items: [
      { href: "/check-in", label: "Check in", icon: MessageSquareText },
      { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
      { href: "/clients", label: "Clients", icon: Handshake },
      { href: "/news", label: "News", icon: Newspaper },
      ...(READS_WEB ? [{ href: "/team", label: "Team", icon: UserRound }] : []),
    ],
  },
];
const ITEMS = GROUPS.flatMap(({ items }) => items);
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
      <div className="hidden pb-3 lg:block">
        {GROUPS.map(({ title, items }) => (
          <Group key={title} title={title}>
            {items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isActive(href) ? "page" : undefined}
                  className={`flex h-9 items-center gap-3 rounded-md px-3 text-sm font-medium -outline-offset-2 ${colour(isActive(href))}`}
                >
                  <Icon aria-hidden className="size-[18px] shrink-0" />
                  {label}
                </Link>
              </li>
            ))}
          </Group>
        ))}
      </div>
      {open && (
        <div
          id="more"
          className="absolute inset-x-0 bottom-full z-30 max-h-[70dvh] overflow-y-auto border-b border-nav-active bg-nav p-2 lg:hidden"
        >
          {GROUPS.map(({ title, items }) => (
            <Group key={title} title={title} isWide>
              {items
                .filter(({ href }) => !FIRST.includes(href))
                .map(({ href, label, icon: Icon }) => (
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
            </Group>
          ))}
        </div>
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

function Group({
  title,
  isWide,
  children,
}: {
  title: string;
  isWide?: boolean;
  children: ReactNode;
}) {
  const id = `menu-${isWide ? "more-" : ""}${title.replace(" ", "-")}`;
  return (
    <section aria-labelledby={id} className="mb-3">
      <h2 id={id} className="px-3 py-1 text-xs font-medium text-nav-text">
        {title}
      </h2>
      <ul className={isWide ? "grid grid-cols-2" : "grid gap-0.5"}>
        {children}
      </ul>
    </section>
  );
}
