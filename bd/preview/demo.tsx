/**
 * The demo: a script that presses the app's own buttons, with a terminal that says what it does.
 * The business is made up. Nothing is sent or saved while it is on.
 */
import { InstallButton } from "./install";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { today } from "@/data/today";
import { forgetFind } from "@/features/find/workspace";
import { forgetMap } from "@/features/map/map-explorer";
import { matchNews } from "@/features/news/match";
import { type NewsItem, suggest } from "@/features/news/suggest";
import { topicOf, TOPICS } from "@/features/news/topics";
import { pinOf, PINS } from "@/features/outreach/plan";
import { STAGES } from "@/features/pipeline/stages";
import {
  ARTICLE,
  COMPANY,
  demo,
  directory,
  EVIDENCE,
  PERSON,
  SENDER,
} from "./demo-data";
import { navigate, refresh } from "./router";
import { local as store } from "./store";

type Tone = "code" | "info" | "good" | "note";
type Line = { tone: Tone; text: string; color?: string };
type View = {
  open: boolean;
  state: "ready" | "running" | "done" | "stopped";
  step: number;
  lines: Line[];
  ring: DOMRect | null;
};
let view: View = {
  // A phone has no room for it until it runs.
  open: false,
  state: "ready",
  step: -1,
  lines: [],
  ring: null,
};
const listeners = new Set<() => void>();
const show = (change: Partial<View>) => {
  view = { ...view, ...change };
  for (const listener of listeners) listener();
};
const print = (text: string, tone: Tone = "info", color?: string) =>
  show({ lines: [...view.lines, { tone, text, color }] });

class Stopped extends Error {}
/** Goes up with every start and stop, so that an older run ends. */
let run = 0;
let mine = 0;
async function pause(ms: number) {
  const started = mine;
  await new Promise((resolve) => setTimeout(resolve, ms));
  if (started !== run) throw new Stopped();
}

const isVisible = (element: Element) => element.getClientRects().length > 0;
async function find<T extends HTMLElement>(
  selector: string,
  text = "",
  seconds = 10,
): Promise<T> {
  for (let left = seconds * 10; left > 0; left--) {
    const found = [...document.querySelectorAll<T>(`#app ${selector}`)].find(
      (element) => isVisible(element) && element.textContent.includes(text),
    );
    if (found) return found;
    await pause(100);
  }
  throw new Error(`“${text || selector}” did not appear`);
}
/** Shows where the script is about to act. */
async function pointAt(element: HTMLElement) {
  element.scrollIntoView({ block: "center", behavior: "smooth" });
  await pause(450);
  show({ ring: element.getBoundingClientRect() });
  await pause(550);
}
async function press(selector: string, text = "", seconds?: number) {
  await pointAt(await find(selector, text, seconds));
  // The page may have drawn it again since.
  (await find(selector, text)).click();
  show({ ring: null });
  await pause(500);
}
/** React listens for the browser's own event, not for a changed value. */
function fill(
  field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string,
) {
  Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field),
    "value",
  )!.set!.call(field, value);
  field.dispatchEvent(
    new Event(field instanceof HTMLSelectElement ? "change" : "input", {
      bubbles: true,
    }),
  );
}
async function type(selector: string, value: string, steps: number) {
  const field = await find<HTMLInputElement>(selector);
  await pointAt(field);
  show({ ring: null });
  for (let i = 1; i <= steps; i++) {
    fill(field, value.slice(0, Math.ceil((value.length * i) / steps)));
    field.scrollTop = field.scrollHeight;
    await pause(45);
  }
  field.scrollTop = 0;
}
async function choose(selector: string, value: string) {
  const field = await find<HTMLSelectElement>(selector);
  await pointAt(field);
  fill(field, value);
  show({ ring: null });
}
const pipeline = () => store().pipelines()[COMPANY.id];
function showStatus() {
  const { stage, followUp } = pipeline();
  const { label, color } = PINS[pinOf(pipeline())];
  print(`Status: ${STAGES[stage!].label}. Pin: ${label}`, "info", color);
  if (followUp) print(`Next step on ${followUp}`);
}
async function log(button: string, note: string, isInterested = false) {
  await press('[aria-label="Log outreach"] button', button);
  await type('input[aria-label="Note"]', note, 15);
  if (isInterested) await choose("select[name=mood]", "replied");
  await press('button[type="submit"]', "Save");
  await pause(700);
  showStatus();
}

const day = () => {
  const date = new Date(`${today()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
};

const QUESTION = "Sportswear in Melbourne, several locations";
const STEPS: { code: string; run: () => Promise<void> }[] = [
  {
    code: `Find.Ask "${QUESTION}"`,
    run: async () => {
      await type("#ask", QUESTION, 12);
      await press('button[type="submit"]', "Find prospects");
      await find("h2", "What fits best", 60);
      const row = await find("main ol > li", COMPANY.name, 30);
      print(`${COMPANY.name}: ask for ${PERSON.name}, ${PERSON.title}`);
      await pointAt(row);
      await pause(1200);
    },
  },
  {
    code: "Pipeline.Add",
    run: async () => {
      const row = await find("main ol > li", COMPANY.name);
      const button = [...row.querySelectorAll("button")].find(
        ({ textContent }) => textContent === "Add to pipeline",
      )!;
      await pointAt(button);
      button.click();
      await find("main ol button", "In the pipeline");
      showStatus();
    },
  },
  {
    code: `Prospect.Open "${COMPANY.name}"`,
    run: async () => {
      await press("main ol a", COMPANY.name);
      await find("h2", "Why this business");
      show({ ring: null });
      print("Why them, whom to contact, what to say, what happened: one page");
      await pause(2500);
    },
  },
  {
    code: "News.Fetch",
    run: async () => {
      print(`Reading ${ARTICLE.publisher} (a made-up paper)`);
      await pause(900);
      print(`“${ARTICLE.title}”`);
      const seenOn = day();
      const [match] = matchNews(
        [
          {
            ...ARTICLE,
            text: ARTICLE.excerpt,
            publishedOn: seenOn,
            seenOn,
            country: "AU",
          },
        ],
        [COMPANY],
      );
      if (!match) throw new Error("The article matched nobody");
      const topic = topicOf(ARTICLE.title, ARTICLE.excerpt);
      demo.article = {
        ...ARTICLE,
        id: "demo",
        companyId: COMPANY.id,
        company: COMPANY.name,
        publishedOn: seenOn,
        seenOn,
        topic,
        matchedBy: "",
      } satisfies NewsItem;
      await pause(900);
      print(`It is about ${COMPANY.name}. Topic: ${TOPICS[topic]}`, "good");
      await pause(900);
    },
  },
  {
    code: "Email.Personalize",
    run: async () => {
      const answer = suggest(
        demo.article!,
        COMPANY,
        store().contacts(COMPANY.id),
        store().summaries()[COMPANY.id],
        pipeline(),
        null,
        store().sender(),
        today(),
      );
      if ("reason" in answer) throw new Error(answer.reason);
      const { draft } = answer.email;
      print(`Good moment to write to ${PERSON.name}. Writing the email`);
      await press("button", "Template 1");
      await type('input[id$="-subject"]', draft.subject, 15);
      await type("textarea", draft.body, 60);
      await pause(2500);
    },
  },
  {
    code: "Email.Send",
    run: async () => {
      await choose("select:has(option[value=role])", "role");
      await press("button", `Send to ${PERSON.email}`);
      await find('[role="status"]', "Sent to");
      print("Sent, as a rehearsal: no email left this page", "good");
      showStatus();
    },
  },
  {
    code: 'Log.Reply "Yes, show me"',
    run: async () => {
      print("Now suppose Mara answers");
      await log(
        "They replied",
        "Yes, show me with our store opening clips",
        true,
      );
    },
  },
  {
    code: 'Log.Meeting "Video call"',
    run: () => log("Meeting booked", "Video call with Mara"),
  },
  {
    code: "Pipeline.Show",
    run: async () => {
      navigate("/pipeline?step=meeting");
      await find("main li", COMPANY.name);
      // The page draws itself twice when it opens.
      await pause(500);
      const row = await find("main li", COMPANY.name);
      print("The pipeline keeps everybody by status, with what comes next");
      await pointAt(row);
      await pause(1800);
      show({ ring: null });
    },
  },
  {
    code: "News.PrintPaper",
    run: async () => {
      navigate("/news");
      await find("article h2", COMPANY.name);
      print("Today’s report leads with it", "good");
      await pause(800);
    },
  },
];

const TABLES = [
  "instagram",
  "outreach",
  "pipeline",
  "answers",
  "notes",
  "contacts",
  "checks",
  "research",
  "list_companies",
];
const database = () =>
  (store() as unknown as { db: import("node:sqlite").DatabaseSync }).db;
let borrowedSender = false;

/** Leaves the map, so that it reads the businesses again when it comes back. */
async function changeBusinesses(change: () => void) {
  navigate("/dashboard");
  while (
    document.querySelector('#app [aria-label="Search businesses"], #app #ask')
  )
    await new Promise((resolve) => setTimeout(resolve, 50));
  change();
  delete directory.AU;
  forgetMap();
  forgetFind();
}

const remove = () => {
  const db = database();
  for (const table of TABLES)
    db.prepare(`DELETE FROM ${table} WHERE company_id = ?`).run(COMPANY.id);
  db.prepare("DELETE FROM companies WHERE id = ?").run(COMPANY.id);
  if (borrowedSender) db.prepare("DELETE FROM sender").run();
  borrowedSender = false;
  demo.article = null;
};

function add() {
  remove();
  const db = database();
  const columns = Object.keys(COMPANY);
  // Read at the same moment as the rest of its state, or it would replace them.
  db.prepare(
    `INSERT INTO companies (${columns.join(", ")}, seen_at)
     SELECT ${columns.map(() => "?").join(", ")}, max(seen_at) FROM companies WHERE country = 'AU'`,
  ).run(...Object.values(COMPANY));
  db.prepare(
    "INSERT INTO contacts (company_id, name, title, email, is_edited) VALUES (?, ?, ?, ?, 1)",
  ).run(COMPANY.id, PERSON.name, PERSON.title, PERSON.email);
  db.prepare("INSERT INTO checks VALUES (?, 'done', ?, NULL, ?)").run(
    COMPANY.id,
    new Date().toISOString(),
    JSON.stringify(EVIDENCE),
  );
  if (!store().sender()) {
    store().saveSender(SENDER);
    borrowedSender = true;
  }
}

async function start() {
  mine = ++run;
  const number = mine;
  demo.isOn = true;
  show({ open: true, state: "running", step: -1, lines: [], ring: null });
  try {
    await changeBusinesses(add);
    navigate("/");
    for (const [index, step] of STEPS.entries()) {
      show({ step: index });
      print(step.code, "code");
      await pause(400);
      await step.run();
      await pause(500);
    }
    print("Finished. Look around, run it again, or clear the demo.", "good");
    show({ state: "done", step: -1 });
  } catch (error) {
    if (number !== run) return;
    console.error(error);
    print(`Stopped: ${(error as Error).message}`, "note");
    show({ state: "stopped", ring: null });
  }
}

function stop() {
  run++;
  print("Stopped", "note");
  show({ state: "stopped", ring: null });
}

async function clear() {
  run++;
  await changeBusinesses(remove);
  demo.isOn = false;
  show({ state: "ready", step: -1, lines: [], ring: null });
  navigate("/");
  refresh();
}

const TONES: Record<Tone, string> = {
  code: "mt-1 font-semibold text-white",
  info: "text-nav-text",
  good: "text-accent-soft",
  note: "text-notice-soft",
};
const PROMPTS: Record<Tone, string> = {
  code: "> ",
  info: "  ",
  good: "✓ ",
  note: "! ",
};
const key =
  "h-9 shrink-0 rounded-md border border-nav-text/40 px-3 font-medium text-white hover:bg-nav-active";
const main =
  "h-9 shrink-0 rounded-md bg-accent px-4 font-semibold text-white hover:bg-accent-strong";

export function Terminal() {
  const { open, state, step, lines, ring } = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => view,
  );
  const code = useRef<HTMLOListElement>(null);
  const output = useRef<HTMLDivElement>(null);
  useEffect(() => {
    output.current?.scrollTo(0, output.current.scrollHeight);
  }, [lines]);
  useEffect(() => {
    code.current?.children[step + 1]?.scrollIntoView({ block: "nearest" });
  }, [step]);
  return (
    <section aria-label="Demo" className="bg-nav text-nav-text print:hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-nav-text/30 px-3 py-2">
        {state === "running" ? (
          <button type="button" className={key} onClick={stop}>
            Stop
          </button>
        ) : (
          <button type="button" className={main} onClick={start}>
            {state === "ready" ? "Run demo" : "Run again"}
          </button>
        )}
        {(state === "done" || state === "stopped") && (
          <button type="button" className={key} onClick={clear}>
            Clear demo
          </button>
        )}
        <p className="order-last w-full min-w-0 text-[13px] sm:order-none sm:w-auto sm:flex-1">
          Made-up business. No email is sent and nothing is saved.
        </p>
        <InstallButton className={`${key} ml-auto`} />
        <button
          type="button"
          className={`${key} max-sm:ml-auto`}
          aria-expanded={open}
          onClick={() => show({ open: !open })}
        >
          {open ? "Hide" : "Show"}
        </button>
      </div>
      {open && (
        <div className="grid h-40 grid-cols-1 border-t border-nav-text/30 font-mono text-[13px] leading-snug sm:h-60 sm:grid-cols-2">
          <ol
            ref={code}
            aria-label="Script"
            className="hidden overflow-y-auto border-r border-nav-text/30 py-2 sm:block"
          >
            <li className="px-3">Sub RunDemo()</li>
            {STEPS.map((item, index) => (
              <li
                key={item.code}
                aria-current={index === step ? "step" : undefined}
                className={`px-3 pl-8 ${index === step ? "bg-notice-soft text-ink" : ""}`}
              >
                {item.code}
              </li>
            ))}
            <li className="px-3">End Sub</li>
          </ol>
          <div
            ref={output}
            role="log"
            aria-label="Output"
            tabIndex={0}
            className="overflow-y-auto px-3 py-2"
          >
            {lines.length ? (
              lines.map(({ tone, text, color }, index) => (
                <p
                  key={index}
                  className={`whitespace-pre-wrap break-words ${TONES[tone]}`}
                >
                  {PROMPTS[tone]}
                  {color && (
                    <span
                      aria-hidden
                      className="mr-2 inline-block size-3 rounded-full border border-white"
                      style={{ background: color }}
                    />
                  )}
                  {text}
                </p>
              ))
            ) : (
              <p>Ready. Press Run demo.</p>
            )}
          </div>
        </div>
      )}
      {ring && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 rounded-lg border-[3px] border-notice"
          style={{
            left: ring.left - 5,
            top: ring.top - 5,
            width: ring.width + 10,
            height: ring.height + 10,
          }}
        />
      )}
    </section>
  );
}
