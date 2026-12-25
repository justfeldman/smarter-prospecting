"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { NAV_ITEMS } from "./navigation";

const LAYOUTS = {
  sidebar: {
    list: "flex flex-col gap-1 px-3",
    link: "flex h-10 items-center gap-3 rounded-md px-3 font-medium",
    active: "bg-nav-active text-white",
    idle: "text-nav-text hover:bg-nav-active/60 hover:text-white",
  },
  tabs: {
    list: "grid grid-cols-5",
    link: "flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium",
    active: "text-accent-strong",
    idle: "text-muted",
  },
} as const;

type Layout = keyof typeof LAYOUTS;

/** The links show at once; the current one is marked when the address is known. */
export function MainNav({ layout }: { layout: Layout }) {
  return (
    <Suspense fallback={<NavLinks layout={layout} pathname="" />}>
      <CurrentNav layout={layout} />
    </Suspense>
  );
}

function CurrentNav({ layout }: { layout: Layout }) {
  return <NavLinks layout={layout} pathname={usePathname()} />;
}

function NavLinks({ layout, pathname }: { layout: Layout; pathname: string }) {
  const styles = LAYOUTS[layout];

  return (
    <nav aria-label="Main">
      <ul className={styles.list}>
        {NAV_ITEMS.map(({ href, label, shortLabel, icon: Icon, section }) => {
          const active =
            pathname === href || pathname.startsWith(`${section ?? href}/`);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`${styles.link} ${active ? styles.active : styles.idle}`}
              >
                <Icon aria-hidden className="size-[18px] shrink-0" />
                {layout === "tabs" ? shortLabel : label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
