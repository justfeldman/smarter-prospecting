import type { Metadata } from "next";
import Link from "next/link";
import { Page, Panel } from "@/components/ui";
import { READS_WEB } from "@/lib/environment";

export const metadata: Metadata = { title: "Settings" };

type Entry = [href: string, title: string, text: string, needsApp?: boolean];
const GROUPS: [string, string, Entry[]][] = [
  [
    "Set up once",
    "",
    [
      ["/email", "Email", "Your details, your mailbox and the four templates."],
      [
        "/connections",
        "Connections",
        "Outlook, Gmail, Calendly, Hunter and Apollo.",
        true,
      ],
      [
        "/team",
        "Team and data",
        "Accounts, invitations, progress and your business file.",
        true,
      ],
    ],
  ],
  [
    "Works in the background",
    "You do not need to open these. They show what the app does by itself.",
    [
      [
        "/ai",
        "Finding new businesses",
        "Where it looks next, how much it reads a day, and what it has learned.",
      ],
      [
        "/reader",
        "Reading websites and news",
        "What was read, from where, and what could not be read.",
        true,
      ],
    ],
  ],
  [
    "For many at once",
    "Not tried with real emails yet.",
    [
      [
        "/email/campaign",
        "Email campaign",
        "The first 1,000, at most 50 emails a day, each batch approved by you.",
      ],
      [
        "/outbound",
        "Today’s 100",
        "A list for one day of calls, with a file to export.",
      ],
    ],
  ],
];

export default function SettingsPage() {
  return (
    <Page title="Settings">
      <div className="grid gap-7">
        {GROUPS.map(([title, note, entries]) => (
          <section key={title}>
            <h2 className="font-semibold">{title}</h2>
            {note && <p className="text-muted">{note}</p>}
            <div className="mt-2">
              <Panel>
                <ul className="divide-y divide-line">
                  {entries
                    .filter(([, , , needsApp]) => READS_WEB || !needsApp)
                    .map(([href, name, text]) => (
                      <li key={href}>
                        <Link
                          href={href}
                          className="block px-4 py-3 -outline-offset-2 hover:bg-subtle"
                        >
                          <span className="font-medium">{name}</span>
                          <span className="block text-muted">{text}</span>
                        </Link>
                      </li>
                    ))}
                </ul>
              </Panel>
            </div>
          </section>
        ))}
      </div>
    </Page>
  );
}
