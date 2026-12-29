"use client";

import {
  BarChart3,
  Building2,
  Handshake,
  Mail,
  Map,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Map", icon: Map },
  { href: "/dashboard", label: "Dashboard", icon: BarChart3 },
  { href: "/companies", label: "Companies", icon: Building2 },
  { href: "/contacts", label: "Contacts", icon: Users },
  { href: "/outbound", label: "Outbound", icon: Send },
  { href: "/email", label: "Email", icon: Mail },
  { href: "/clients", label: "Clients", icon: Handshake },
  { href: "/ai", label: "AI", icon: Sparkles },
];

/** Sidebar on desktop, tabs along the bottom on phones. */
export function MainNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="shrink-0 bg-nav pb-[env(safe-area-inset-bottom)] lg:w-48 lg:px-3"
    >
      <p className="hidden h-16 items-center px-3 text-[15px] font-semibold text-white lg:flex">
        Prospect Map
      </p>
      <ul className="grid grid-cols-8 lg:flex lg:flex-col lg:gap-1">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active =
            pathname === href ||
            (href !== "/" && pathname.startsWith(`${href}/`));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-1 text-[9px] font-medium tracking-tight -outline-offset-2 lg:h-10 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-md lg:px-3 lg:text-sm lg:tracking-normal ${
                  active
                    ? "bg-nav-active text-white"
                    : "text-nav-text hover:text-white"
                }`}
              >
                <Icon aria-hidden className="size-[18px] shrink-0" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
