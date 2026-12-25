import { useRouter } from "next/navigation";
import { useEffect } from "react";

const SECONDS = 5;

/** Reload the page's data regularly while something is still running. */
export function useRefreshWhile(running: boolean) {
  const router = useRouter();
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => router.refresh(), SECONDS * 1000);
    return () => clearInterval(timer);
  }, [running, router]);
}
