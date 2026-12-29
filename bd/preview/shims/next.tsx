/** The few parts of Next.js that the pages use. */
import {
  type AnchorHTMLAttributes,
  type ComponentType,
  lazy,
  Suspense,
} from "react";
import { navigate, path, refresh } from "../router";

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
  `#${href.slice(1).replace(/\/|[?&]\w+=/g, "-") || "map"}`;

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
export const useRouter = () => ({ refresh });
export const connection = async () => {};
export class NotFound extends Error {}
export function notFound(): never {
  throw new NotFound();
}
export { refresh };
