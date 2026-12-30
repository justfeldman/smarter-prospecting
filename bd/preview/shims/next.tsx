/** The few parts of Next.js that the pages use. */
import {
  type AnchorHTMLAttributes,
  type ComponentType,
  lazy,
  Suspense,
} from "react";
import { navigate, path, refresh } from "../router";
import { pull } from "../saved";

export default function Link({
  href,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return (
    <a
      href={toHash(href)}
      onClick={(event) => {
        onClick?.(event);
        if (event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        navigate(href);
      }}
      {...props}
    />
  );
}

/** Addresses may only be plain names: /companies/ab12 is #companies-ab12, ?show=all is -all. */
export const toHash = (href: string) =>
  `#${href.slice(1).replace(/\/|[?&]\w+=/g, "-") || "find"}`;

export function dynamic<P extends object>(
  load: () => Promise<{ default: ComponentType<P> }>,
) {
  const Loaded = lazy(load) as ComponentType<P>;
  return function Dynamic(props: P) {
    return (
      <Suspense>
        <Loaded {...props} />
      </Suspense>
    );
  };
}

export const usePathname = path;
/** The app asks its server again. This page asks its own database what other devices saved. */
const router = {
  refresh: () => void pull().then((isNew) => isNew && refresh()),
};
export const useRouter = () => router;
export const connection = async () => {};
export class NotFound extends Error {}
export function notFound(): never {
  throw new NotFound();
}
export { refresh };
