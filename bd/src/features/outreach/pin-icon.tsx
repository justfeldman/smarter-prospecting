import type { PinKind } from "./plan";

/** Line drawings from Lucide (ISC licence), 24 by 24. The map and its legend draw the same ones. */
export const PIN_PATHS: Partial<Record<PinKind | "picked", string>> = {
  picked: "M20 6 9 17l-5-5",
  emailed: "M3 5h18v14H3zM3 7l9 6 9-6",
  called:
    "M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z",
  visited: "M12 21s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12zM12 11.5v-5",
  messaged: "M4 4h16v12H11l-5 5v-5H4z",
  replied: "M20 18v-2a4 4 0 0 0-4-4H4M9 17l-5-5 5-5",
  meeting: "M4 5h16v16H4zM16 2v5M8 2v5M4 11h16",
  client:
    "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z",
  closed: "M18 6 6 18M6 6l12 12",
};

export function PinIcon({ kind, color }: { kind: PinKind; color: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-5 shrink-0">
      <circle cx="12" cy="12" r="12" fill={color} />
      {PIN_PATHS[kind] && (
        <path
          d={PIN_PATHS[kind]}
          transform="translate(5.4 5.4) scale(.55)"
          fill="none"
          stroke="#fff"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </svg>
  );
}
