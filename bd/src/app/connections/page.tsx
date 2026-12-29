import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Page, Panel, textLink } from "@/components/ui";
import { store } from "@/data/store";
import { CopyNow, KeyForm, MeetingsNow } from "@/features/connections/forms";
import { serviceAccount } from "@/features/connections/services";
import { EmailAccount } from "@/features/outreach/account-form";
import { connectedAddress } from "@/features/outreach/mail-account";
import { copiedAt, FILE, outlookAddress } from "@/features/outreach/outlook";
import { ConnectOutlook } from "@/features/outreach/outlook-form";

export const metadata: Metadata = { title: "Connections" };

function Outside({ href, children }: { href: string; children: string }) {
  return (
    <a className={textLink} href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

export default async function ConnectionsPage() {
  await connection();
  const saved = await store();
  const { userId } = saved;
  const outlook = await outlookAddress(userId);
  const mailbox = await connectedAddress(userId);
  const calendly = await serviceAccount(userId, "calendly");
  const copied = await copiedAt(userId);
  return (
    <Page
      title="Connections"
      intro="Sign in to the tools you already use. Everything works without them, and each one only adds to it."
    >
      <div className="grid gap-6">
        <Service
          title="Outlook, calendar and OneDrive"
          does="Sends your emails, logs the answers, turns a company green when a meeting is in your calendar, and keeps a file for Excel up to date in your OneDrive."
        >
          {outlook ? (
            <div className="grid gap-3">
              <EmailAccount connected={outlook} />
              <p className="text-muted">
                {copied
                  ? `“${FILE}” is in the Apps folder of your OneDrive. Last updated ${copied.slice(0, 16).replace("T", " ")} UTC, and then once a day.`
                  : `“${FILE}” appears in the Apps folder of your OneDrive within a few minutes.`}{" "}
                What you change in that file does not come back here.
              </p>
              <CopyNow />
            </div>
          ) : (
            <ConnectOutlook clientId={await saved.outlookClient()} />
          )}
        </Service>
        {!outlook && (
          <Service
            title="Gmail"
            does="Sends your emails. Answers in Gmail are not read, so log those yourself."
          >
            <EmailAccount connected={mailbox} />
          </Service>
        )}
        <Service
          title="Calendly"
          does="A company that books a meeting turns green by itself."
        >
          <KeyForm service="calendly" label="Calendly" account={calendly} />
          {!calendly && (
            <Help>
              In Calendly open{" "}
              <Outside href="https://calendly.com/integrations/api_webhooks">
                Integrations, API and webhooks
              </Outside>{" "}
              and make a personal access token.
            </Help>
          )}
        </Service>
        {(outlook || calendly) && (
          <section>
            <MeetingsNow />
            <p className="mt-2 text-muted">
              The app also looks every five minutes. It only acts on meetings
              with companies in your lists.
            </p>
          </section>
        )}
        <Service
          title="Hunter"
          does="Finds people and their addresses at a company, with the public page that shows each address. Use it on the Contacts tab of a company."
        >
          <KeyForm
            service="hunter"
            label="Hunter"
            account={await serviceAccount(userId, "hunter")}
          />
          <Help>
            Your key is at{" "}
            <Outside href="https://hunter.io/api-keys">
              hunter.io/api-keys
            </Outside>
            . Each search uses your Hunter credits.
          </Help>
        </Service>
        <Service
          title="Apollo"
          does="Finds who runs a company. Use it on the Contacts tab of a company."
        >
          <KeyForm
            service="apollo"
            label="Apollo"
            account={await serviceAccount(userId, "apollo")}
          />
          <Help>
            Make a key in Apollo under Settings, Integrations, API. Searching is
            free. Each name you keep uses Apollo credits.
          </Help>
        </Service>
        <section>
          <h2 className="mb-2 font-semibold">Opened by hand</h2>
          <p className="max-w-prose">
            LinkedIn does not let programs like this one read Sales Navigator,
            and Meta’s Ad Library offers programs only some kinds of ads.
            Company cards have links that open LinkedIn and the Ad Library on
            the right company.
          </p>
        </section>
        <p className="max-w-prose text-muted">
          Keys and permissions stay in files on the computer that runs the app.
          They are yours alone: nobody else on the{" "}
          <Link href="/team" className="underline underline-offset-4">
            team
          </Link>{" "}
          sends from your mailbox or sees your keys here.
        </p>
      </div>
    </Page>
  );
}

const Help = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-2 text-muted">{children}</p>
);

function Service({
  title,
  does,
  children,
}: {
  title: string;
  does: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-2 max-w-prose text-muted">{does}</p>
      <Panel>
        <div className="p-4">{children}</div>
      </Panel>
    </section>
  );
}
