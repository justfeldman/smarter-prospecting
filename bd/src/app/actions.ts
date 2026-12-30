"use server";

import { refresh } from "next/cache";
import { store } from "@/data/store";
import { startOfDay, today } from "@/data/today";
import type { OutreachKind, Question, Stage } from "@/data/model";
import { OUTREACH } from "@/features/outreach/plan";
import { COUNTRY_KEYS, isCountry, openOrder } from "@/lib/countries";
import {
  byCompany,
  CAMPAIGN,
  EMAILS_PER_DAY,
  MIX,
  pickAudience,
} from "@/features/outreach/campaign";
import {
  connect,
  disconnect,
  MailError,
  sendMail,
} from "@/features/outreach/mail-account";
import {
  type Draft,
  type Reason,
  REASONS,
} from "@/features/outreach/templates";
import {
  beginSignIn,
  disconnectOutlook,
  finishSignIn,
  OutlookError,
  type SignIn,
} from "@/features/outreach/outlook";
import { READS_WEB } from "@/lib/environment";
import { acceptsMail } from "@/features/outreach/mail-domain";
import { readExport } from "@/features/outreach/replies";
import { checkOutlook, saveReplies } from "@/features/outreach/sync-replies";
import { openRegion, runRound } from "@/features/learning/engine";
import { startChecks, startResearch } from "@/features/research/runner";

/** Adds companies to the daily list that Outbound works from. Returns how many were added. */
export async function addToToday(companyIds: string[]): Promise<number> {
  return add(today(), true, companyIds);
}

/** Adds companies to a named list, making the list if it is new. */
export async function saveToList(
  listName: string,
  companyIds: string[],
): Promise<number> {
  const name = String(listName).trim().slice(0, 80);
  if (!name) throw new Error("A list needs a name");
  return add(name, false, companyIds);
}

async function add(name: string, isDaily: boolean, companyIds: string[]) {
  const saved = await store();
  const added = await saved.addToList(
    await saved.createList(name, isDaily),
    companyIds.map(String),
  );
  refresh();
  return added;
}

export async function removeFromList(listId: string, companyId: string) {
  await (await store()).removeFromList(String(listId), String(companyId));
  refresh();
}

export async function deleteList(listId: string) {
  await (await store()).deleteList(String(listId));
  refresh();
}

/** Researches the companies that have not been, or one again. Returns how many are waiting. */
export async function research(
  companyIds: string[],
  again = false,
): Promise<number> {
  const queued = await (
    await store()
  ).queueResearch(companyIds.map(String), again === true);
  startResearch();
  refresh();
  return queued;
}

/** Reads home pages to score companies. Returns how many are waiting. */
export async function checkFit(companyIds: string[]): Promise<number> {
  const queued = await (
    await store()
  ).queueChecks(companyIds.slice(0, 500).map(String));
  startChecks();
  refresh();
  return queued;
}

export async function saveAnswer(
  companyId: string,
  question: Question,
  answer: "yes" | "no" | null,
) {
  await (await store()).saveAnswer(String(companyId), question, answer);
  refresh();
}

export async function saveStage(companyId: string, stage: Stage | null) {
  await (await store()).saveStage(String(companyId), stage);
  refresh();
}

/** Who looks after a prospect. Null for nobody. */
export async function saveOwner(companyId: string, userId: string | null) {
  await (
    await store()
  ).saveOwner(String(companyId), userId === null ? null : String(userId));
  refresh();
}

/** Takes back an entry that was wrong. */
export async function removeOutreach(companyId: string, id: string) {
  await (await store()).removeOutreach(String(companyId), String(id));
  refresh();
}

export async function changeOutreach(
  companyId: string,
  id: string,
  text: string,
) {
  await (
    await store()
  ).changeOutreach(
    String(companyId),
    String(id),
    String(text).trim().slice(0, 500),
  );
  refresh();
}

export async function saveFollowUp(companyId: string, date: string | null) {
  if (date !== null && !/^\d{4}-\d\d-\d\d$/.test(date))
    throw new Error("That is not a date");
  await (await store()).saveFollowUp(String(companyId), date);
  refresh();
}

export async function logOutreach(
  companyId: string,
  kind: OutreachKind,
  text: string,
  followUp: string | null,
  reason: Reason | null = null,
) {
  if (!Object.hasOwn(OUTREACH, kind)) throw new Error("Unknown outreach");
  if (reason !== null && !Object.hasOwn(REASONS, reason))
    throw new Error("Unknown reason");
  if (followUp !== null && !/^\d{4}-\d\d-\d\d$/.test(followUp))
    throw new Error("That is not a date");
  await (
    await store()
  ).logOutreach(
    String(companyId),
    kind,
    String(text).trim().slice(0, 500),
    followUp,
    reason,
  );
  refresh();
}

export async function saveSender(form: FormData) {
  const field = (name: string) =>
    String(form.get(name) ?? "")
      .trim()
      .slice(0, 200);
  const sender = {
    name: field("name"),
    email: field("email"),
    business: field("business"),
    address: field("address"),
  };
  if (
    Object.values(sender).some((value) => !value) ||
    !sender.email.includes("@")
  )
    throw new Error("All four are needed");
  await (await store()).saveSender(sender);
  refresh();
}

export async function setTop(
  listId: string,
  companyId: string,
  isTop: boolean,
) {
  if (
    !(await (
      await store()
    ).setTop(String(listId), String(companyId), isTop === true))
  )
    throw new Error("This company cannot be chosen");
  refresh();
}

export async function suggestTop(listId: string) {
  await (await store()).suggestTop(String(listId));
  refresh();
}

export async function saveContact(companyId: string, form: FormData) {
  const field = (name: string) =>
    String(form.get(name) ?? "")
      .trim()
      .slice(0, 200) || null;
  const name = field("name");
  if (!name) throw new Error("A contact needs a name");
  await (
    await store()
  ).saveContact(String(companyId), {
    name,
    title: field("title"),
    email: field("email"),
    phone: field("phone"),
  });
  refresh();
}

export async function removeContact(contactId: string) {
  await (await store()).removeContact(String(contactId));
  refresh();
}

export async function saveNotes(companyId: string, text: string) {
  await (
    await store()
  ).saveNotes(String(companyId), String(text).slice(0, 10_000));
  refresh();
}

export async function connectEmail(
  form: FormData,
): Promise<{ error?: string }> {
  const { userId } = await store();
  try {
    await connect(
      userId,
      String(form.get("address") ?? "").trim(),
      String(form.get("password") ?? ""),
    );
  } catch (error) {
    return { error: said(error) };
  }
  refresh();
  return {};
}

export async function disconnectEmail() {
  const { userId } = await store();
  await disconnect(userId);
  await disconnectOutlook(userId);
  refresh();
}

/** Sends a draft to the user's own address, and nowhere else. */
export async function sendTestEmail(draft: Draft): Promise<{ error?: string }> {
  // Checked first: an action can be called by anybody who can open the app.
  const saved = await store();
  const sender = await saved.sender();
  if (!sender) return { error: "Fill in “About you” first." };
  return deliver(saved.userId, sender.email, draft, sender.name);
}

/** Companies that an email is on its way to, so that two people cannot send at the same moment. */
const sending = new Set<string>();

/** Sends one email that the user has read to one person, and logs it. */
export async function sendCompanyEmail(
  companyId: string,
  to: string,
  draft: Draft,
  reason: Reason,
  followUp: string | null,
): Promise<{
  error?: string;
  /** Only this company is left out: the next one can go. */
  isOnlyThis?: boolean;
}> {
  const id = String(companyId);
  if (sending.has(id))
    return { error: "Somebody is writing to them right now." };
  sending.add(id);
  try {
    return await sendOne(id, String(to), draft, reason, followUp);
  } finally {
    sending.delete(id);
  }
}

async function sendOne(
  companyId: string,
  to: string,
  draft: Draft,
  reason: Reason,
  followUp: string | null,
): Promise<{
  error?: string;
  /** Only this company is left out: the next one can go. */
  isOnlyThis?: boolean;
}> {
  const saved = await store();
  const record = await saved.record(companyId);
  const sender = record?.sender;
  if (!record || !sender) return { error: "Fill in “About you” first." };
  if (!Object.hasOwn(REASONS, reason))
    return { error: "Choose why you may email them." };
  const { company, contacts, research, pipeline } = record;
  if (
    contacts.some(({ doNotEmail }) => doNotEmail) ||
    (research?.status === "done" && research.findings.refusesEmail) ||
    pipeline?.stage === "notFit"
  )
    return { error: "This company is not to be emailed." };
  if (![company.email, ...contacts.map(({ email }) => email)].includes(to))
    return { error: "That address does not belong to this company." };
  // Only a full reading shows whether they refuse marketing email.
  if (
    READS_WEB &&
    reason === "role" &&
    company.website &&
    (!research || research.status === "queued")
  ) {
    await saved.queueResearch([company.id]);
    void startResearch();
    return {
      isOnlyThis: true,
      error:
        "We are reading their website first, to see whether they refuse marketing email. Try again in a few minutes.",
    };
  }
  const today = await saved.emailedSince(startOfDay());
  if (today.includes(company.id))
    return { error: "They already got an email today." };
  if (today.length >= EMAILS_PER_DAY)
    return { error: `Today’s limit of ${EMAILS_PER_DAY} emails is reached.` };
  if ((await acceptsMail(to)) === "no")
    return {
      isOnlyThis: true,
      error: `${to.split("@")[1]} does not take email. Remove that address.`,
    };
  const sent = await deliver(saved.userId, to, draft, sender.name);
  if (sent.error) return sent;
  try {
    await logOutreach(
      company.id,
      "email",
      `${draft.subject} (to ${to})`,
      followUp,
      reason,
    );
  } catch (error) {
    console.error(error);
    return {
      error:
        "The email was sent, but it could not be logged. Do not send it again; press Emailed instead.",
    };
  }
  return {};
}

async function deliver(
  userId: string,
  to: string,
  draft: Draft,
  name: string,
): Promise<{ error?: string }> {
  const subject = String(draft.subject).replace(/\s+/g, " ").trim();
  const body = String(draft.body).trim();
  if (!subject || !body) return { error: "It needs a subject and a message." };
  try {
    await sendMail(userId, to, { subject, body }, name);
    return {};
  } catch (error) {
    return { error: said(error) };
  }
}

function said(error: unknown): string {
  if (error instanceof MailError || error instanceof OutlookError)
    return error.message;
  console.error(error);
  return "That did not work. Try again.";
}

/** Starts Microsoft's sign-in. The user finishes it on Microsoft's own page. */
export async function connectOutlook(
  clientId: string,
): Promise<SignIn | { error: string }> {
  await store();
  try {
    return await beginSignIn(String(clientId).trim());
  } catch (error) {
    return { error: said(error) };
  }
}

/** Asks whether the user has finished there. */
export async function finishOutlook(
  clientId: string,
  device: string,
): Promise<{ done?: boolean; error?: string }> {
  const saved = await store();
  const id = String(clientId).trim();
  try {
    const done = await finishSignIn(saved.userId, id, String(device));
    if (done) {
      // The next person on the team does not have to look it up.
      await saved.saveOutlookClient(id);
      refresh();
    }
    return { done };
  } catch (error) {
    return { error: said(error) };
  }
}

export type Synced = { replies?: number; refusals?: number; error?: string };

/** Looks in the connected Outlook inbox now. */
export async function checkReplies(): Promise<Synced> {
  try {
    const result = await checkOutlook(await store());
    refresh();
    return result ?? { error: "Outlook is not connected." };
  } catch (error) {
    return { error: said(error) };
  }
}

/** Takes answers from a file that Outlook exported. */
export async function importReplies(csv: string): Promise<Synced> {
  const messages = readExport(String(csv));
  if (!messages)
    return {
      error: "This file has no columns for the sender and the subject.",
    };
  try {
    const result = await saveReplies(await store(), messages);
    refresh();
    return result;
  } catch (error) {
    return { error: said(error) };
  }
}

/** Turns the engine on or off, and sets its pace. */
export async function saveGrowth(isOn: boolean, roundsPerDay: number) {
  if (!Number.isInteger(roundsPerDay) || roundsPerDay < 1 || roundsPerDay > 24)
    throw new Error("1 to 24 rounds a day");
  await (await store()).saveGrowth({ isOn: isOn === true, roundsPerDay });
  refresh();
}

/** Opens a region in the background. It can take a few minutes. */
export async function startRegion(country: string, region: string) {
  if (!isCountry(country) || !openOrder(country).includes(region))
    throw new Error("Unknown region");
  await store();
  void openRegion(country, region).catch(console.error);
  refresh();
}

/** Starts a round in the background. */
export async function startRound() {
  await store();
  void runRound().catch(console.error);
  refresh();
}

/** Fills the campaign's list with the best companies of each country. Sends nothing. */
export async function buildCampaign(): Promise<number> {
  const saved = await store();
  const fits = await saved.fits();
  const contacts = byCompany(await saved.contacts());
  const summaries = await saved.summaries();
  const pipelines = await saved.pipelines();
  const picked = [];
  for (const country of COUNTRY_KEYS)
    picked.push(
      ...pickAudience(
        await saved.companies(country),
        fits,
        contacts,
        summaries,
        pipelines,
        MIX[country],
      ).map(({ id }, index) => ({ id, place: index / MIX[country] })),
    );
  // Mixed, so that every day reaches both countries.
  picked.sort((a, b) => a.place - b.place);
  const ids = picked.map(({ id }) => id);
  const added = await add(CAMPAIGN, false, ids);
  // Their sites are read before anybody writes to them.
  if (READS_WEB) await research(ids);
  return added;
}
