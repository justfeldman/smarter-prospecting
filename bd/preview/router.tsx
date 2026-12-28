import type { ReactNode } from "react";
import { toHash } from "./shims/next";

let current = "/";
export const path = () => current;
let show: string | undefined;
export const search = () => ({ show });

let render: () => void = () => {};
let changed: () => void = () => {};
export function onRender(draw: () => void, save: () => void) {
  render = draw;
  changed = save;
}
/** After an action: draw what the data now says, and keep it. */
export function refresh() {
  render();
  changed();
}

export function navigate(href: string) {
  if (/\/csv$/.test(href)) return;
  if (toHash(href) === location.hash) return;
  location.hash = toHash(href);
}

const NESTED = /^(companies|lists)-(.+)$/;
export function readHash() {
  const name = location.hash.slice(1);
  const nested = NESTED.exec(name);
  show = name === "contacts-all" ? "all" : undefined;
  current =
    !name || name === "map"
      ? "/"
      : nested
        ? `/${nested[1]}/${nested[2]}`
        : `/${name.replace(/-all$/, "")}`;
}

export type PageFunction = (props: {
  params: Promise<Record<string, string>>;
  searchParams: Promise<{ show?: string }>;
}) => Promise<ReactNode>;
