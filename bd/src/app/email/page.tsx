import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, quietButton } from "@/components/ui";
import { store } from "@/data/store";
import { today } from "@/data/today";
import { EmailAccount, SenderForm } from "@/features/outreach/account-form";
import { TestEmail } from "@/features/outreach/composer";
import { Replies } from "@/features/outreach/outlook-form";
import { outlookAddress } from "@/features/outreach/outlook";
import { OWN_PASSWORD } from "@/lib/environment";
import { connectedAddress } from "@/features/outreach/mail-account";
import { DueList } from "@/features/outreach/due-list";

export const metadata: Metadata = { title: "Email" };

export default async function EmailPage() {
  await connection();
  const saved = await store();
  const sender = await saved.sender();
  const connected = await connectedAddress(saved.userId);
  return (
    <Page
      title="Email"
      intro="Pick a template, read it, send it. Nothing goes out until you press Send."
    >
      <p className="mb-6">
        <Link href="/email/campaign" className={quietButton}>
          Open the campaign: the first 1,000
        </Link>
      </p>
      <div className="grid gap-6">
        <Section title="Your email account">
          {OWN_PASSWORD && !connected ? (
            <p>
              None is connected.{" "}
              <Link
                href="/connections"
                className="underline underline-offset-4"
              >
                Connect Outlook or Gmail
              </Link>
            </p>
          ) : (
            <EmailAccount connected={connected} />
          )}
        </Section>
        <Section title="Replies">
          <Replies outlook={!!(await outlookAddress(saved.userId))} />
        </Section>
        <Section title="About you">
          <SenderForm sender={sender} />
        </Section>
        <Section title="Send yourself a test">
          <TestEmail sender={sender} connected={!!connected} />
        </Section>
        <section>
          <h2 className="mb-2 font-semibold">Follow-ups due</h2>
          <DueList
            companies={await saved.savedCompanies()}
            pipelines={await saved.pipelines()}
            today={today()}
          />
          <p className="mt-2 text-muted">
            To write to a company, open its card on the{" "}
            <Link href="/" className="underline underline-offset-4">
              map
            </Link>{" "}
            and choose Outreach.
          </p>
        </section>
      </div>
    </Page>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 font-semibold">{title}</h2>
      <Panel>
        <div className="p-4">{children}</div>
      </Panel>
    </section>
  );
}
