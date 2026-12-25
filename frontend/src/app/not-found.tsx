import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-1 text-muted">
        This page or prospect does not exist, or has been removed.
      </p>
      <Link
        href="/prospects"
        className="mt-4 inline-flex min-h-10 items-center font-medium text-accent-strong underline underline-offset-4"
      >
        View all prospects
      </Link>
    </div>
  );
}
