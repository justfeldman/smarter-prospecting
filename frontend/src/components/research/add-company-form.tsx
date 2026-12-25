"use client";

import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import type { Vertical } from "@/types/verticals";
import { errorMessage, researchApi } from "@/lib/research-api";

const input =
  "h-10 w-full rounded-md border border-line bg-surface px-3 text-base text-ink sm:text-sm";

export function AddCompanyForm({ verticals }: { verticals: Vertical[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "");
    setSaving(true);
    setError(null);
    try {
      const company = await researchApi.addCompany({
        name: text("name"),
        website: text("website"),
        ticker: text("ticker"),
        location: text("location"),
        vertical: text("vertical"),
      });
      form.reset();
      router.push(`/prospects/${company.slug}/research`);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-3 px-4 py-4">
      <label className="grid gap-1 text-xs text-muted">
        Company name
        <input
          name="name"
          required
          minLength={2}
          maxLength={120}
          autoComplete="off"
          className={input}
        />
      </label>
      <label className="grid gap-1 text-xs text-muted">
        Website
        <input
          name="website"
          maxLength={200}
          placeholder="company.com"
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          className={input}
        />
      </label>
      <label className="grid gap-1 text-xs text-muted">
        City
        <input
          name="location"
          maxLength={120}
          autoComplete="off"
          className={input}
        />
      </label>
      <label className="grid gap-1 text-xs text-muted">
        Vertical
        <select name="vertical" className={input}>
          <option value="">None</option>
          {verticals.map((v) => (
            <option key={v.slug} value={v.slug}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-muted">
        US stock ticker, if listed
        <input
          name="ticker"
          maxLength={10}
          autoComplete="off"
          className={input}
        />
      </label>
      {error && (
        <p role="alert" className="text-negative">
          {error}
        </p>
      )}
      <Button type="submit" disabled={saving}>
        Add company
      </Button>
      <p className="text-xs text-muted">
        Enter public information only. Never enter confidential or client
        details.
      </p>
    </form>
  );
}
