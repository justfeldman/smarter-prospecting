/** Brings a user's mailbox and calendars up to date with the company records. */
import type { Store } from "@/data/app-store";
import { callListCsv } from "@/features/companies/csv";
import { byCompany } from "@/features/outreach/campaign";
import { findMeetings, type Meeting } from "@/features/outreach/meetings";
import {
  copiedAt,
  outlookAddress,
  outlookMeetings,
  saveToOneDrive,
} from "@/features/outreach/outlook";
import { checkOutlook } from "@/features/outreach/sync-replies";
import { calendlyMeetings } from "./services";

const DAY = 86_400_000;
const AHEAD = 60 * DAY;

/** Logs meetings in Outlook and Calendly with companies in our lists. Returns how many are new. */
export async function checkMeetings(store: Store): Promise<number | null> {
  const from = new Date();
  const to = new Date(from.getTime() + AHEAD);
  const calendars = [
    await outlookMeetings(store.userId, from, to),
    await calendlyMeetings(store.userId, from, to),
  ].filter((found): found is Meeting[] => found !== null);
  if (!calendars.length) return null;
  const found = findMeetings(
    calendars.flat(),
    await store.savedCompanies(),
    byCompany(await store.contacts()),
    await store.pipelines(),
  );
  for (const { companyId, day } of found)
    await store.logOutreach(
      companyId,
      "meeting",
      `On ${day}, from your calendar`,
      day,
    );
  return found.length;
}

/** Writes everybody we work on to the user's OneDrive, for Excel. */
export async function copyToOneDrive(store: Store): Promise<void> {
  await saveToOneDrive(
    store.userId,
    callListCsv(
      await store.savedCompanies(),
      await store.summaries(),
      await store.fits(),
      await store.pipelines(),
    ),
  );
}

/** What happens by itself, every few minutes. One service that fails does not stop the next. */
export async function syncUser(store: Store): Promise<void> {
  await checkOutlook(store).catch(console.error);
  await checkMeetings(store).catch(console.error);
  if (!(await outlookAddress(store.userId))) return;
  const last = await copiedAt(store.userId);
  if (!last || Date.now() - Date.parse(last) > DAY)
    await copyToOneDrive(store).catch(console.error);
}
