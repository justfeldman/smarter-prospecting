"use client";

import {
  BarChart3,
  Kanban,
  type LucideIcon,
  Search,
  Send,
  Settings,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = {
  href: string;
  /** Where a phone starts, when that is another page. */
  phone?: string;
  label: string;
  icon: LucideIcon;
  /** The other pages of the section. */
  pages: string[];
};

/** Four steps of one process, and what somebody sets up once. */
const ITEMS: Item[] = [
  {
    href: "/",
    phone: "/near",
    label: "Find",
    icon: Search,
    pages: ["/map", "/near", "/companies", "/lists", "/contacts"],
  },
  {
    href: "/go",
    label: "Reach out",
    icon: Send,
    pages: ["/check-in", "/linkedin", "/instagram"],
  },
  { href: "/pipeline", label: "Pipeline", icon: Kanban, pages: [] },
  {
    href: "/performance",
    label: "Performance",
    icon: BarChart3,
    pages: ["/news", "/dashboard"],
  },
  {
    href: "/settings",
    label: "Settings",
    icon: Settings,
    pages: ["/email", "/connections", "/team", "/ai", "/reader", "/outbound"],
  },
];

const colour = (active: boolean) =>
  active ? "bg-nav-active text-white" : "text-nav-text hover:text-white";

/** Sidebar on a computer, tabs along the bottom of a phone. */
export function MainNav() {
  const pathname = usePathname();
  if (pathname === "/sign-in" || pathname.startsWith("/join/")) return null;
  const isActive = ({ href, pages }: Item) =>
    [href, ...pages].some(
      (page) =>
        pathname === page || (page !== "/" && pathname.startsWith(`${page}/`)),
    );
  return (
    <nav
      aria-label="Main"
      className="shrink-0 bg-nav pb-[env(safe-area-inset-bottom)] lg:w-44 lg:overflow-y-auto lg:px-3 print:hidden"
    >
      <p className="hidden h-16 items-center px-3 text-[15px] font-semibold text-white lg:flex">
        Prospect Map
      </p>
      <ul className="hidden gap-1 lg:grid">
        {ITEMS.map((item) => (
          <li
            key={item.href}
            className="last:mt-3 last:border-t last:border-nav-active last:pt-3"
          >
            <Link
              href={item.href}
              aria-current={isActive(item) ? "page" : undefined}
              className={`flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium -outline-offset-2 ${colour(isActive(item))}`}
            >
              <item.icon aria-hidden className="size-[18px] shrink-0" />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
      <ul className="grid grid-cols-5 lg:hidden">
        {ITEMS.map((item) => (
          <li key={item.href}>
            <Link
              href={item.phone ?? item.href}
              aria-current={isActive(item) ? "page" : undefined}
              className={`flex h-14 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium -outline-offset-2 ${colour(isActive(item))}`}
            >
              <item.icon aria-hidden className="size-[18px] shrink-0" />
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
