import type { ReactNode } from "react";
import { MainNav } from "./main-nav";

function Brand() {
  return (
    <span className="flex items-center gap-2.5 font-semibold text-white">
      <svg viewBox="0 0 24 24" aria-hidden className="size-6">
        <path
          d="M4 20v-6M10 20v-9M16 20V6"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="21" cy="4.5" r="2.2" className="fill-[#3cc4a8]" />
      </svg>
      Smarter Prospecting
    </span>
  );
}

/** Sidebar on desktop; top bar and bottom tabs on phones and tablets. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:pl-60">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-surface px-4 py-2 focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col bg-nav lg:flex">
        <div className="flex h-16 items-center px-5 text-[15px]">
          <Brand />
        </div>
        <MainNav layout="sidebar" />
        <p className="mt-auto border-t border-nav-active px-5 py-4 text-xs text-nav-text">
          Includes sample data. The ten sample companies, their people and banks
          are fictional.
        </p>
      </aside>

      <header className="bg-nav pt-[env(safe-area-inset-top)] lg:hidden">
        <div className="flex h-13 items-center justify-between px-4">
          <Brand />
          <span className="text-xs text-nav-text">Includes sample data</span>
        </div>
      </header>

      <main
        id="main"
        className="mx-auto max-w-[1320px] px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-7"
      >
        {children}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        <MainNav layout="tabs" />
      </div>
    </div>
  );
}
