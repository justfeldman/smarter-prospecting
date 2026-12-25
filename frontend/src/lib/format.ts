const NOT_AVAILABLE = "n/a";

const millions = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const wholeNumber = new Intl.NumberFormat("en-US");
const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const longDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** Always in millions, so figures in a column compare at a glance. */
export function formatMoney(dollars: number) {
  const sign = dollars < 0 ? "-" : "";
  return `${sign}$${millions.format(Math.abs(dollars) / 1_000_000)}M`;
}

export function formatPercent(
  value: number | null,
  { signed = false }: { signed?: boolean } = {},
) {
  if (value === null) return NOT_AVAILABLE;
  const text = `${(value * 100).toFixed(1)}%`;
  return signed && value > 0 ? `+${text}` : text;
}

export function formatMultiple(value: number | null) {
  return value === null ? NOT_AVAILABLE : `${value.toFixed(1)}x`;
}

export function formatNumber(value: number) {
  return wholeNumber.format(value);
}

/** Date and time in the reader's own time zone. For use in the browser only. */
export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatDate(iso: string, style: "short" | "long" = "short") {
  return (style === "short" ? shortDate : longDate).format(new Date(iso));
}
