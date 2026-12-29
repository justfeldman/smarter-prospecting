import type { Company, Pipeline } from "../../data/model.ts";
import { isDue, type PinKind, pinOf } from "../outreach/plan.ts";
import type { Fits } from "./filters.ts";

/** How a pin looks. A company without an entry is a plain one. */
export type PinLook = {
  kind: PinKind;
  /** On one of our lists, though not contacted. */
  picked: boolean;
  high: boolean;
  /** We said we would be back by today. */
  due: boolean;
};

export function pinLooks(
  companies: readonly Company[],
  pipelines: Record<string, Pipeline>,
  saved: ReadonlySet<string>,
  fits: Fits,
  today: string,
): ReadonlyMap<string, PinLook> {
  const looks = new Map<string, PinLook>();
  for (const { id } of companies) {
    const look = {
      kind: pinOf(pipelines[id]),
      picked: saved.has(id),
      high: fits[id]?.priority === "high",
      due: isDue(pipelines[id], today),
    };
    if (look.kind !== "none" || look.picked || look.high || look.due)
      looks.set(id, look);
  }
  return looks;
}
