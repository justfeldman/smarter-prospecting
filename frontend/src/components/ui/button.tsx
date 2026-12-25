import type { ComponentProps } from "react";

export function Button({ className = "", ...props }: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={`inline-flex h-10 items-center justify-center whitespace-nowrap rounded-md bg-accent px-4 font-medium text-white hover:bg-accent-strong disabled:cursor-default disabled:bg-subtle disabled:text-muted ${className}`}
      {...props}
    />
  );
}
