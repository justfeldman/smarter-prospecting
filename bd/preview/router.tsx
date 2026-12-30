import type { ReactNode } from "react";
import { toHash } from "./shims/next";

let current = "/";
export const path = () => current;
let query: Record<string, string | undefined> = {};
export const search = () => query;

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

const NESTED = /^(companies|lists|email)-(.+)$/;
const NEWS = /^news(?:-(day|week|month))?(-1)?$/;
const INSTAGRAM = /^instagram(?:-(\w+))?$/;
const PIPELINE = /^pipeline-(\w+?)(?:-me)?$/;
const PERFORMANCE = /^performance-(\w+)$/;
const COUNTRY = /^(?:dashboard|go)-([A-Z]{2})$/;
/** A phone starts with what is close by; the search is one tap away. */
const START = () => (matchMedia("(max-width: 1023px)").matches ? "/near" : "/");
export function readHash() {
  const name = location.hash.slice(1);
  const nested = NESTED.exec(name);
  query = {
    show: name === "contacts-all" ? "all" : INSTAGRAM.exec(name)?.[1],
    country: COUNTRY.exec(name)?.[1],
    period: NEWS.exec(name)?.[1] ?? PERFORMANCE.exec(name)?.[1],
    step: PIPELINE.exec(name)?.[1],
    sample: NEWS.exec(name)?.[2] && "1",
  };
  current = !name
    ? START()
    : name === "find"
      ? "/"
      : NEWS.test(name)
        ? "/news"
        : INSTAGRAM.test(name)
          ? "/instagram"
          : PIPELINE.test(name)
            ? "/pipeline"
            : PERFORMANCE.test(name)
              ? "/performance"
              : nested
                ? `/${nested[1]}/${nested[2]}`
                : `/${name.replace(/-(all|[A-Z]{2})$/, "")}`;
}

export type PageFunction = (props: {
  params: Promise<Record<string, string>>;
  searchParams: Promise<typeof query>;
}) => Promise<ReactNode>;
