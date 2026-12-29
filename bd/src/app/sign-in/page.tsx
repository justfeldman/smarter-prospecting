import type { Metadata } from "next";
import { connection } from "next/server";
import { Page } from "@/components/ui";
import { AccountForm } from "@/features/team/account-form";
import { hasAccounts } from "@platform/accounts.ts";
import { platform } from "@platform/setup.ts";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage() {
  await connection();
  const isReady = await hasAccounts(await platform());
  return (
    <Page
      title="Sign in"
      intro={
        isReady
          ? "New here? Ask the owner for an invitation link."
          : "Nobody has an account yet. The owner makes the first one with the command “npm run platform -- link”, on the computer that runs the app."
      }
    >
      {isReady && <AccountForm kind="signIn" />}
    </Page>
  );
}
