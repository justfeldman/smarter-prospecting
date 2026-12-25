"use client";

import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { control, Field } from "@/components/ui/field";
import { errorMessage, researchApi } from "@/lib/research-api";
import type { Vertical } from "@/types/verticals";

export function IdealSizeForm({ vertical }: { vertical: Vertical }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSaving(true);
    setMessage(null);
    try {
      await researchApi.setIdealSize(
        vertical.slug,
        Number(data.get("smallest")),
        Number(data.get("largest")),
      );
      setMessage("Saved. Leads are filtered by the new size.");
      router.refresh();
    } catch (reason) {
      setMessage(errorMessage(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="flex flex-wrap items-end gap-x-3 gap-y-3 px-4 py-4"
    >
      <p className="w-full lg:mr-auto lg:w-auto lg:self-center">
        {vertical.idealProspect}
      </p>
      <div className="w-28">
        <Field label="Employees from">
          <input
            type="number"
            name="smallest"
            min={0}
            required
            defaultValue={vertical.idealMinEmployees}
            className={control}
          />
        </Field>
      </div>
      <div className="w-28">
        <Field label="Employees to">
          <input
            type="number"
            name="largest"
            min={0}
            required
            defaultValue={vertical.idealMaxEmployees}
            className={control}
          />
        </Field>
      </div>
      <Button type="submit" disabled={saving}>
        Save
      </Button>
      <p role="status" className="w-full text-xs text-muted">
        {message ??
          "This size range is listed first in Lead Finder. Larger businesses are hidden there by default."}
      </p>
    </form>
  );
}
