import type { Metadata } from "next";
import { connection } from "next/server";
import { Page } from "@/components/ui";
import { AccountForm } from "@/features/team/account-form";
import { findInvitation } from "@platform/accounts.ts";
import { platform } from "@platform/setup.ts";

export const metadata: Metadata = {
  title: "Your account",
  // The address of this page is a secret.
  referrer: "no-referrer",
};

export default async function JoinPage({ params }: PageProps<"/join/[token]">) {
  await connection();
  const { token } = await params;
  const invitation = await findInvitation(await platform(), token);
  if (!invitation)
    return (
      <Page
        title="This link no longer works"
        intro="It was used already, or it is more than seven days old. Ask for a new one."
      />
    );
  return (
    <Page
      title={invitation.email ? "Choose a new password" : "Make your account"}
      intro={
        invitation.email
          ? "It signs you out everywhere else."
          : "You get your own sign-in, your own mailbox connection and your own name on everything you do. The owner can see your progress."
      }
    >
      <AccountForm
        kind="invitation"
        token={token}
        name={invitation.name}
        email={invitation.email}
      />
    </Page>
  );
}
