import type { Ownership, OwnershipStatus } from "@/types/ownership";

export const OWNERSHIP_LABELS: Record<OwnershipStatus, string> = {
  independent: "Independent",
  part_of_group: "Part of larger group",
  unknown: "Unknown",
};

export function describeOwnership(
  status: OwnershipStatus,
  parent: string | null,
) {
  return parent
    ? `${OWNERSHIP_LABELS[status]}: ${parent}`
    : OWNERSHIP_LABELS[status];
}

/** One line for a list: the answer and how far to trust it. */
export function summariseOwnership(ownership: Ownership) {
  const answer = describeOwnership(ownership.ownership, ownership.parentName);
  if (ownership.isChecking) return `${answer}, checking now`;
  if (ownership.isManual) return `${answer}, set by you`;
  if (ownership.checkedAt === null) {
    return ownership.error
      ? `${answer}, last check failed`
      : `${answer}, not checked yet`;
  }
  return answer;
}
