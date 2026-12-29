"use client";

import { useState, useTransition } from "react";
import { removeContact, saveContact } from "@/app/actions";
import { Button, control, Source, textLink } from "@/components/ui";
import type { Contact } from "@/data/model";
import { linkedInUrl } from "@/features/fit/links";
import { READS_WEB } from "@/lib/environment";
import { FindPeople } from "./find-people";

const SHOWN = 5;

export function CompanyContacts({
  companyId,
  companyName,
  contacts,
  researched,
  onChange,
}: {
  companyId: string;
  companyName: string;
  contacts: Contact[];
  researched: boolean;
  onChange: () => void;
}) {
  const [editing, setEditing] = useState<Contact | "new" | null>(null);
  const [all, setAll] = useState(false);
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const run = (work: () => Promise<void>) =>
    start(async () => {
      setFailed(false);
      try {
        await work();
        setEditing(null);
        onChange();
      } catch {
        setFailed(true);
      }
    });

  const form = (contact: Contact | null) => (
    <form
      className="grid gap-2 py-3"
      action={(data) => run(() => saveContact(companyId, data))}
    >
      {contact ? (
        <input type="hidden" name="name" value={contact.name} />
      ) : (
        <input
          name="name"
          required
          maxLength={200}
          aria-label="Name"
          placeholder="Name"
          className={control}
        />
      )}
      <input
        name="title"
        maxLength={200}
        aria-label="Title"
        placeholder="Title"
        defaultValue={contact?.title ?? ""}
        className={control}
      />
      <input
        name="email"
        type="email"
        aria-label="Email"
        placeholder="Email"
        defaultValue={contact?.email ?? ""}
        className={control}
      />
      <input
        name="phone"
        type="tel"
        maxLength={50}
        aria-label="Phone"
        placeholder="Phone"
        defaultValue={contact?.phone ?? ""}
        className={control}
      />
      <div className="flex items-center gap-2">
        <Button type="submit" disabled={pending}>
          Save contact
        </Button>
        <button
          type="button"
          className="h-10 px-2 text-muted underline underline-offset-4"
          onClick={() => setEditing(null)}
        >
          Cancel
        </button>
      </div>
    </form>
  );

  return (
    <section>
      <h3 className="font-semibold">Contacts</h3>
      {!contacts.length && editing !== "new" && (
        <p className="mt-1 text-muted">
          {researched
            ? "The pages we read name nobody with a job title. Ask for the owner or marketing manager when you call."
            : "Nobody found yet. Researching the company reads its team page."}
        </p>
      )}
      <a
        className={textLink}
        href={linkedInUrl(companyName)}
        target="_blank"
        rel="noreferrer"
      >
        Search LinkedIn for their marketing team
      </a>
      <ul className="divide-y divide-line">
        {contacts.slice(0, all ? undefined : SHOWN).map((contact) => (
          <li key={contact.id} className="py-2.5">
            {editing === contact ? (
              <>
                <p className="font-medium">{contact.name}</p>
                {form(contact)}
              </>
            ) : (
              <>
                <p>
                  <strong className="font-medium">{contact.name}</strong>
                  {contact.title && (
                    <span className="text-muted">, {contact.title}</span>
                  )}
                </p>
                {contact.email && (
                  <p className="break-words">{contact.email}</p>
                )}
                {contact.doNotEmail && (
                  <p className="font-medium text-negative">
                    Do not send marketing email. They or their company said no.
                  </p>
                )}
                {contact.phone && (
                  <a
                    className={textLink}
                    href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}
                  >
                    {contact.phone}
                  </a>
                )}
                <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted">
                  {contact.sourceUrl ? (
                    <Source url={contact.sourceUrl} />
                  ) : (
                    "Added by you"
                  )}
                  {contact.sourceUrl && contact.isEdited && "Changed by you"}
                  <button
                    type="button"
                    aria-label={`Edit ${contact.name}`}
                    className="min-h-6 underline underline-offset-4 hover:text-ink"
                    onClick={() => setEditing(contact)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${contact.name}`}
                    disabled={pending}
                    className="min-h-6 underline underline-offset-4 hover:text-ink"
                    onClick={() => run(() => removeContact(contact.id))}
                  >
                    Remove
                  </button>
                </p>
              </>
            )}
          </li>
        ))}
      </ul>
      {contacts.length > SHOWN && !all && (
        <button
          type="button"
          className={`${textLink} block min-h-9`}
          onClick={() => setAll(true)}
        >
          Show all {contacts.length}
        </button>
      )}
      {editing === "new" ? (
        form(null)
      ) : (
        <button
          type="button"
          className={`${textLink} min-h-9`}
          onClick={() => setEditing("new")}
        >
          Add a contact
        </button>
      )}
      {READS_WEB && <FindPeople companyId={companyId} onChange={onChange} />}
      {failed && (
        <p role="alert" className="text-negative">
          That was not saved. Try again.
        </p>
      )}
    </section>
  );
}
