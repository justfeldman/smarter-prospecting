"use client";

import { useState, useTransition } from "react";
import {
  type Answer,
  createFirstAccount,
  enterAccount,
  useInvitation as acceptInvitation,
} from "@/app/account-actions";
import { Button, control } from "@/components/ui";

const FIELDS = {
  name: { label: "Your name", type: "text", autoComplete: "name" },
  email: { label: "Email address", type: "email", autoComplete: "username" },
  password: { label: "Password", type: "password", autoComplete: "" },
} as const;

/** Signs in, or makes an account. `token` is the secret of an invitation. */
export function AccountForm({
  kind,
  token,
  name = "",
  email = null,
}: {
  kind: "signIn" | "first" | "invitation";
  token?: string;
  name?: string;
  /** Known already, so it cannot be changed here. */
  email?: string | null;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isNew = kind !== "signIn";
  const send = (data: FormData): Promise<Answer | undefined> =>
    kind === "signIn"
      ? enterAccount(data)
      : kind === "first"
        ? createFirstAccount(data)
        : acceptInvitation(token!, data);
  const fields = (["name", "email", "password"] as const).filter(
    (field) => isNew || field !== "name",
  );
  return (
    <form
      className="grid max-w-sm gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        start(async () => {
          setError(null);
          setError((await send(data))?.error ?? null);
        });
      }}
    >
      {fields.map((field) => {
        const { label, type, autoComplete } = FIELDS[field];
        return (
          <label key={field} className="grid gap-1">
            {label}
            <input
              name={field}
              type={type}
              required
              readOnly={field === "email" && !!email}
              defaultValue={
                field === "name" ? name : field === "email" ? (email ?? "") : ""
              }
              minLength={isNew && field === "password" ? 10 : undefined}
              maxLength={200}
              autoComplete={
                autoComplete || (isNew ? "new-password" : "current-password")
              }
              className={`${control} read-only:bg-subtle`}
            />
            {isNew && field === "password" && (
              <span className="text-muted">
                At least 10 characters. Do not use your email password.
              </span>
            )}
          </label>
        );
      })}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? "One moment" : isNew ? "Make my account" : "Sign in"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-negative">
          {error}
        </p>
      )}
    </form>
  );
}
