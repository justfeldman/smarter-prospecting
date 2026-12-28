/** Today's date where the app is running, such as 2026-12-28. Daily lists are named by it. */
export function today(): string {
  return new Date().toLocaleDateString("en-CA");
}

/** "Monday, December 28" for a daily list; other lists keep their own name. */
export function listTitle(list: { name: string; isDaily: boolean }): string {
  if (!list.isDaily) return list.name;
  return new Date(`${list.name}T12:00:00`).toLocaleDateString("en-CA", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}
