"use server";

import { refresh } from "next/cache";
import { store, workspaceOf } from "@/data/store";
import { savePeople } from "@platform/research.ts";
import {
  connectService,
  findPeople,
  type FoundPerson,
  isKeyService,
  reveal,
  ServiceError,
} from "@/features/connections/services";
import { mayKeepEmail } from "@/features/connections/rules";
import { checkMeetings, copyToOneDrive } from "@/features/connections/sync";
import { forget } from "@/features/connections/vault";
import { OutlookError } from "@/features/outreach/outlook";
import { siteOf } from "@/lib/sites";

type Answer = { error?: string };

function said(error: unknown): string {
  if (error instanceof ServiceError || error instanceof OutlookError)
    return error.message;
  console.error(error);
  return "That did not work. Try again.";
}

export async function connectKey(
  service: string,
  form: FormData,
): Promise<Answer> {
  const { userId } = await store();
  if (!isKeyService(service)) return { error: "Unknown service" };
  try {
    await connectService(userId, service, String(form.get("key") ?? "").trim());
  } catch (error) {
    return { error: said(error) };
  }
  refresh();
  return {};
}

export async function disconnectKey(service: string): Promise<void> {
  const { userId } = await store();
  if (isKeyService(service)) await forget(userId, service);
  refresh();
}

export async function lookForMeetings(): Promise<{ found?: number } & Answer> {
  try {
    const found = await checkMeetings(await store());
    refresh();
    return found === null
      ? { error: "Connect Outlook or Calendly first." }
      : { found };
  } catch (error) {
    return { error: said(error) };
  }
}

export async function copyNow(): Promise<Answer> {
  try {
    await copyToOneDrive(await store());
    refresh();
    return {};
  } catch (error) {
    return { error: said(error) };
  }
}

/** Asks Hunter and Apollo who runs a company. */
export async function lookForPeople(
  companyId: string,
): Promise<{ people?: FoundPerson[] } & Answer> {
  const saved = await store();
  const company = await saved.company(String(companyId));
  const site = siteOf(company?.website ?? null);
  if (!site) return { error: "This company has no website of its own." };
  try {
    return { people: await findPeople(saved.userId, site) };
  } catch (error) {
    return { error: said(error) };
  }
}

/** Keeps one of them as a contact, with the address only where we may use it. */
export async function keepPerson(
  companyId: string,
  person: FoundPerson,
): Promise<{ note?: string } & Answer> {
  const saved = await store();
  const company = await saved.company(String(companyId));
  if (!company) return { error: "This company does not exist." };
  try {
    const full = person.id
      ? await reveal(saved.userId, String(person.id))
      : person;
    const name = String(full.name).trim().slice(0, 200);
    if (!name) return { error: "This person has no name." };
    const mayKeep = !!full.email && mayKeepEmail(company.country, full.page);
    const title = full.title ? String(full.title).slice(0, 200) : null;
    const email = mayKeep ? String(full.email).slice(0, 200) : null;
    if (email && full.page) {
      const { database, session } = workspaceOf(saved);
      // The page that shows the address is the proof that it is published.
      await savePeople(database, session.organizationId, [
        {
          company: company.id,
          name,
          title,
          email,
          phone: null,
          source: String(full.page).slice(0, 2000),
          at: new Date().toISOString(),
          edited: true,
          removed: false,
        },
      ]);
    } else
      await saved.saveContact(
        company.id,
        { name, title, email, phone: null },
        full.source === "hunter" ? "Hunter" : "Apollo",
      );
    refresh();
    return {
      note: !full.email
        ? `${name} is saved. No address was found.`
        : mayKeep
          ? `${name} is saved.`
          : `${name} is saved without the address, because no public page shows it. Call and ask for them by name.`,
    };
  } catch (error) {
    return { error: said(error) };
  }
}
