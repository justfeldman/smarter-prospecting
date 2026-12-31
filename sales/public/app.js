import * as backend from "./backend.js";
import {
  addressesOf,
  ANGLES,
  factsOf,
  gmailLink,
  missingFrom,
  PLAYBOOK,
  plainDraft,
  promptFor,
  readAnswer,
  warningsOf,
  wholeText,
} from "./email.js";
import {
  anglesOf,
  ENOUGH as LEARNS_FROM,
  farthest,
  learn,
  lessonsPrompt,
  PROBLEMS,
  problemsOf,
  provenOf,
  rank,
  readLessons,
  refusalsOf,
  toldOf,
} from "./learn.js";

// ---------- The pipeline: change the stages here, and in supabase/schema.sql ----------
/** What each column is for. `goesOn` finishes "40% …" once there is enough to say so. */
const STAGES = {
  new: { name: "New lead", job: "Call or write to them" },
  contacted: {
    name: "Contacted",
    job: "Try until they answer",
    goesOn: "replied",
  },
  replied: { name: "Replied", job: "Book a meeting", goesOn: "got a meeting" },
  meeting: {
    name: "Meeting",
    job: "Show samples and ask",
    goesOn: "were won",
  },
  won: { name: "Won", job: "Hand over to production" },
  lost: { name: "Lost", job: "Say why, so we learn" },
};
const KEYS = Object.keys(STAGES),
  WAY = KEYS.slice(0, 5);

/** What can happen, where the card goes then, and in how many days somebody should look again. */
const HAPPENED = {
  noAnswer: { text: "No answer", to: "contacted", days: 3 },
  wrote: { text: "Sent a message", to: "contacted", days: 3 },
  replied: { text: "They replied", to: "replied", days: 1 },
  booked: { text: "Meeting booked", to: "meeting" },
  again: { text: "No answer", days: 2 },
  thinking: { text: "Needs time", days: 7 },
  won: { text: "Won it", to: "won" },
  no: { text: "Not interested", to: "lost" },
  later: { text: "Try again in 3 months", to: "contacted", days: 90 },
};
const NEXT = {
  new: ["noAnswer", "wrote", "replied", "booked", "no"],
  contacted: ["noAnswer", "wrote", "replied", "booked", "no"],
  replied: ["again", "booked", "no"],
  meeting: ["won", "thinking", "no"],
  won: [],
  lost: ["later"],
};
/** How long to wait for an answer to an email. */
const EMAIL_DAYS = 4;
/** Where a card goes when somebody drags it, it looks for attention after this many days. */
const DAYS = { contacted: 3, replied: 1 };
const REASONS = [
  "No budget",
  "Happy with what they have",
  "Not a fit",
  "Never answered",
  "Bad timing",
  "Other",
];

const TOGETHER = 4;
const MOST_PASTED = 50;
const SHOWN = 15;
/** Fewer than this says nothing about how well it goes. */
const ENOUGH = 5;
const FIELDS = [
  "site",
  "name",
  "kind",
  "country",
  "city",
  "locations",
  "phone",
  "website",
  "person",
  "title",
  "score",
  "why",
  "call",
  "message",
  "research",
  "source",
];

// ---------- Small helpers ----------
const $ = (id) => document.getElementById(id);
const label = (stage) => STAGES[stage]?.name ?? "Taken off";
/** An element. Text goes in as text, never as markup. */
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props))
    if (v != null && v !== false)
      k.startsWith("on")
        ? (e[k] = v)
        : k === "text"
          ? (e.textContent = v)
          : k === "value"
            ? (e.value = v)
            : e.setAttribute(k, v === true ? "" : v);
  e.append(...kids.flat(Infinity).filter(Boolean));
  return e;
};
const button = (text, onclick, more) =>
  el("button", { type: "button", text, onclick, ...more });
const link = (href, text, cls) =>
  /^(https?|tel):/.test(href ?? "") &&
  el("a", {
    href,
    text,
    class: cls,
    ...(href.startsWith("http") && { target: "_blank", rel: "noopener" }),
  });
const day = (at) =>
  new Date(at).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
/** A date as the person's own calendar shows it, some days from now. */
const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
};
const money = (n) => `$${Math.round(n).toLocaleString("en-CA")}`;
const problem = (text = "") => {
  $("problem").textContent = text;
};
let timer;
// Held here, because a dialog that shows it throws it out when its contents change.
const said = $("toast");
const toast = (text) => {
  clearTimeout(timer);
  said.textContent = text;
  said.hidden = false;
  // An open dialog covers everything outside it.
  (document.querySelector("dialog[open]") ?? document.body).append(said);
  timer = setTimeout(() => (said.hidden = true), 3500);
};
/** The same as in reader/sites.ts: what identifies a website. */
const siteOf = (website) => {
  try {
    return new URL(website).hostname
      .toLowerCase()
      .replace(
        /^(www|stores?|shop|locations?|en|fr|m)\.(?!(com|net)\.au$)(?=[^.]+\.)/,
        "",
      );
  } catch {
    return "";
  }
};

const isOpen = (l) => l.stage !== "won" && l.stage !== "lost";
const isDue = (l) => isOpen(l) && !!l.due && l.due <= inDays(0);
function dateText({ stage, due }) {
  const now = inDays(0),
    on = due && day(`${due}T12:00`);
  if (stage === "meeting")
    return !due
      ? "Set the meeting day"
      : due < now
        ? `How did ${on} go?`
        : due === now
          ? "Meeting today"
          : `Meeting ${on}`;
  return !due
    ? ""
    : due < now
      ? `Overdue, ${on}`
      : due === now
        ? "Follow up today"
        : `Follow up ${on}`;
}
const triesOf = (l) =>
  (l.log ?? []).filter(({ what }) => what === HAPPENED.noAnswer.text).length;
// ---------- State ----------
let team = [],
  me = null,
  leads = new Map(),
  known = new Set(),
  ready = false,
  open = null,
  draft = "",
  onlyToday = false,
  searching = null,
  playbook = PLAYBOOK,
  view = "pipeline",
  writing = null,
  learned = learn([]),
  saving = 0;
const more = new Set();
let ui = { who: "", kind: "", town: "", country: "" };
try {
  ui = { ...ui, ...JSON.parse(localStorage.getItem("sales-board")) };
} catch {
  /* A fresh start. */
}
const keep = () => {
  try {
    localStorage.setItem("sales-board", JSON.stringify(ui));
  } catch {
    /* Not remembered. */
  }
};

async function load() {
  const before = saving;
  let rows;
  try {
    let book;
    [rows, book] = await Promise.all([backend.load(), backend.playbook()]);
    playbook = { ...PLAYBOOK, ...book };
  } catch (error) {
    console.error(error);
    return problem("The board could not be loaded. Check your connection.");
  }
  // What was asked before somebody saved is already old.
  if (before !== saving || document.querySelector(".drag")) return;
  known = new Set(rows.map(({ site }) => site));
  leads = new Map(
    rows.filter(({ stage }) => stage !== "removed").map((row) => [row.id, row]),
  );
  ready = true;
  draw();
  if (
    $("box").open &&
    open &&
    !document.activeElement?.matches("textarea,select,input")
  )
    drawBox();
}

/** An email somebody still has to do something with. */
const emailState = (l) => (!isOpen(l) ? "" : (l.email?.state ?? ""));
/** Whether an email could be written to them now. */
const canWrite = (l) =>
  isOpen(l) && !l.research?.refusesEmail && !emailState(l);

/** How much a lead is worth contacting: what was seen, changed by how others like it went. */
const worthOf = (l) => rank(l, learned).score;

/** Shows a change at once, and puts it back if it could not be saved. */
async function save(id, values, done) {
  const before = leads.get(id);
  if (!before) return false;
  saving++;
  problem();
  values.stage === "removed"
    ? leads.delete(id)
    : leads.set(id, { ...before, ...values });
  draw();
  try {
    const row = await backend.change(id, values);
    if (row.stage !== "removed") leads.set(id, row);
    if (done) toast(done);
    return true;
  } catch (error) {
    console.error(error);
    leads.set(id, before);
    toast("That was not saved. Try again.");
    return false;
  } finally {
    saving++;
    draw();
  }
}
async function put(rows) {
  const added = await backend.add(rows);
  saving++;
  for (const row of added) {
    leads.set(row.id, row);
    known.add(row.site);
  }
  draw();
  return added;
}

/** Somebody dragged the card or chose a stage. */
async function move(id, stage) {
  const l = leads.get(id);
  if (!l || l.stage === stage) return;
  const saved = await save(
    id,
    { stage, due: DAYS[stage] ? inDays(DAYS[stage]) : null },
    `${l.name}: ${label(stage)}`,
  );
  // These two need one more answer.
  if (saved && !$("box").open && (stage === "meeting" || stage === "lost"))
    show(id);
}
/** Somebody said what happened: the card goes where it belongs, with the next date and what they typed. */
async function happened(id, key) {
  const { text, to, days } = HAPPENED[key],
    l = leads.get(id),
    stage = to ?? l.stage;
  const due = days ? inDays(days) : null,
    note = $("note")?.value ?? l.note;
  if (
    !(await save(
      id,
      { stage, due, note, happened: text },
      `${text}. ${stage === l.stage ? dateText({ stage, due }) : `Moved to ${label(stage)}`}`,
    ))
  )
    return;
  draft = "";
  if (open !== id) return;
  // Nothing more to say about this one: on to the next. A meeting needs its day, a no its reason, a win its brief.
  if (["meeting", "lost", "won"].includes(stage) && key !== "thinking") {
    drawBox();
    $("box").scrollTop = 0;
    ($("dueOn") ?? $("reason") ?? $("brief"))?.focus();
  } else $("box").close();
}

// ---------- Board ----------
function draw() {
  if (!ready) return;
  learned = learn([...leads.values()]);
  drawEmails();
  // Never while somebody types there.
  if (view === "learning" && !$("learning").contains(document.activeElement))
    drawLearning();
  const all = [...leads.values()],
    words = ui.q?.trim().toLowerCase();
  const mine = all.filter(
    (l) =>
      (!ui.who || l.owner === ui.who) &&
      (!words ||
        [l.name, l.person, l.city, l.kind]
          .join(" ")
          .toLowerCase()
          .includes(words)),
  );
  const waiting = mine.filter(isDue).length;
  if (!waiting) onlyToday = false;
  $("today").textContent = onlyToday ? "Show everything" : `Today: ${waiting}`;
  $("today").disabled = !waiting;
  $("today").setAttribute("aria-pressed", onlyToday);
  const inPlay = all.filter(isOpen).reduce((n, l) => n + (l.value ?? 0), 0),
    won = all.filter(({ stage }) => stage === "won");
  $("sum").textContent = [
    `${all.filter(isOpen).length} open`,
    inPlay && `${money(inPlay)} in play`,
    `${won.length} won${won.some(({ value }) => value) ? `, ${money(won.reduce((n, l) => n + (l.value ?? 0), 0))}` : ""}`,
  ]
    .filter(Boolean)
    .join("  ·  ");

  const far = mine.map(farthest),
    reached = (at) => far.filter((n) => n >= at).length;
  const date = (l) => (isOpen(l) && l.due) || "9";
  const shown = mine
    .filter((l) => !onlyToday || isDue(l))
    .sort(
      (a, b) =>
        date(a).localeCompare(date(b)) ||
        (a.stage === "new" && worthOf(b) - worthOf(a)) ||
        String(b.moved_at).localeCompare(a.moved_at),
    );
  const left = $("board").scrollLeft,
    tops = [...$("board").querySelectorAll(".cards")].map((c) => c.scrollTop),
    had = document.activeElement?.closest?.(".lead")?.dataset.id;
  $("board").replaceChildren(
    ...KEYS.map((stage) =>
      column(
        stage,
        shown.filter((l) => l.stage === stage),
        reached,
      ),
    ),
  );
  $("board").scrollLeft = left;
  $("board")
    .querySelectorAll(".cards")
    .forEach((c, i) => (c.scrollTop = tops[i] ?? 0));
  if (had)
    $("board")
      .querySelector(`[data-id="${CSS.escape(had)}"]`)
      ?.focus();
  $("jump").replaceChildren(
    ...KEYS.map((stage) =>
      button(
        `${label(stage)} ${shown.filter((l) => l.stage === stage).length}`,
        () =>
          $("board")
            .querySelector(`[data-stage=${stage}]`)
            .scrollIntoView({ inline: "center", block: "nearest" }),
      ),
    ),
  );
}
function column(stage, mine, reached) {
  const { name, job, goesOn } = STAGES[stage],
    at = WAY.indexOf(stage),
    from = reached(at),
    worth = mine.reduce((n, l) => n + (l.value ?? 0), 0);
  const list = more.has(stage) ? mine : mine.slice(0, SHOWN);
  const col = el(
    "section",
    { class: "col", "data-stage": stage },
    el("h2", {}, name, el("span", { class: "soft", text: mine.length })),
    el("p", { class: "soft small", text: job }),
    el("p", {
      class: "soft small facts",
      text: [
        worth > 0 && money(worth),
        goesOn &&
          from >= ENOUGH &&
          `${Math.round((100 * reached(at + 1)) / from)}% ${goesOn}`,
      ]
        .filter(Boolean)
        .join("  ·  "),
    }),
    stage === "new" && button("Find leads", openFinder, { class: "main wide" }),
    el(
      "div",
      { class: "cards" },
      list.map(card),
      mine.length > list.length &&
        button(
          `Show ${mine.length - list.length} more`,
          () => {
            more.add(stage);
            draw();
          },
          { class: "wide" },
        ),
      !mine.length &&
        el("p", {
          class: "soft small",
          text:
            stage === "new" && !leads.size
              ? "Start here. Leads arrive in this column."
              : "Nobody here",
        }),
    ),
  );
  col.ondragover = (e) => {
    e.preventDefault();
    col.classList.add("over");
  };
  col.ondragleave = (e) => {
    if (!col.contains(e.relatedTarget)) col.classList.remove("over");
  };
  col.ondrop = (e) => {
    e.preventDefault();
    col.classList.remove("over");
    document.querySelector(".drag")?.classList.remove("drag");
    move(e.dataTransfer.getData("text/plain"), stage);
  };
  return col;
}
function card(l) {
  const tries = l.stage === "contacted" ? triesOf(l) : 0,
    when = isOpen(l) && dateText(l);
  const e = el(
    "button",
    {
      type: "button",
      class: "lead",
      draggable: "true",
      "data-id": l.id,
      onclick: () => show(l.id),
    },
    el("b", { text: l.name }),
    el("span", {
      class: "soft small",
      text: [l.person ?? l.city, l.owner && `${l.owner}’s`]
        .filter(Boolean)
        .join(", "),
    }),
    el(
      "span",
      { class: "tags" },
      when &&
        el("span", {
          class: `tag${isDue(l) || (l.stage === "meeting" && !l.due) ? " late" : ""}`,
          text: when,
        }),
      emailState(l) &&
        el("span", {
          class: "tag go",
          text:
            emailState(l) === "approved" ? "Email approved" : "Email to check",
        }),
      tries > 1 && el("span", { class: "tag", text: `Tried ${tries} times` }),
      l.value > 0 && el("span", { class: "tag", text: money(l.value) }),
      l.stage === "lost" &&
        el("span", { class: "tag", text: l.lost_reason ?? "Say why" }),
    ),
  );
  e.ondragstart = (event) => {
    event.dataTransfer.setData("text/plain", l.id);
    e.classList.add("drag");
  };
  e.ondragend = () => e.classList.remove("drag");
  return e;
}
$("today").onclick = () => {
  onlyToday = !onlyToday;
  draw();
};
$("who").onchange = (e) => {
  ui.who = e.target.value;
  keep();
  draw();
};
$("q").oninput = (e) => {
  ui.q = e.target.value;
  draw();
};

// ---------- One card ----------
const head = (name, under) =>
  el(
    "div",
    { class: "dhead" },
    el(
      "div",
      {},
      el("h2", { id: "boxName", text: name }),
      under && el("p", { text: under }),
    ),
    button("Close", () => $("box").close()),
  );
function show(id) {
  open = id;
  draft = "";
  drawBox();
  if (!$("box").open && leads.has(id)) $("box").showModal();
  $("box").scrollTop = 0;
}
const copier = (text) => {
  const b = button("Copy", async () => {
    try {
      await navigator.clipboard.writeText(text);
      b.textContent = "Copied";
    } catch {
      b.textContent = "Select the text to copy it";
    }
  });
  return b;
};

/** What the people who make the videos need to start. */
const briefOf = (l) =>
  [
    `New client: ${l.name}`,
    l.person && `Ask for: ${[l.person, l.title].filter(Boolean).join(", ")}`,
    l.phone && `Phone: ${l.phone}`,
    l.website && `Website: ${l.website}`,
    [l.kind, l.city].filter(Boolean).join(", "),
    l.value && `Worth: ${money(l.value)}`,
    l.owner && `Sold by: ${l.owner}`,
    l.why?.length > 0 &&
      `\nSeen on their website:\n${l.why.map(({ text }) => `- ${text}`).join("\n")}`,
    l.learned?.problem && `\nTheir problem: ${l.learned.problem}`,
    l.learned?.words && `In their words: “${l.learned.words}”`,
    l.note && `\nNotes:\n${l.note}`,
    "\nStill to get: their footage, their logo, and their OK to use both.",
  ]
    .filter(Boolean)
    .join("\n");

function drawBox() {
  const l = leads.get(open),
    id = open;
  if (!l) return $("box").close();
  const pick = (name, value, options, then, more) =>
    el(
      "label",
      { text: name },
      el(
        "select",
        { onchange: (e) => then(e.target.value), ...more },
        options.map(([k, t]) =>
          el("option", { value: k, text: t, selected: k === value }),
        ),
      ),
    );
  const again = async (saved) => {
    const kept = draft;
    await saved;
    draft = kept;
    if (open === id && $("box").open) drawBox();
  };
  const people =
    l.person &&
    `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: `${l.person} ${l.name}` })}`;
  const sample = isOpen(l) && backend.samples[l.kind],
    words = l.stage === "new" || l.stage === "contacted";
  $("box").replaceChildren(
    head(l.name, [l.kind, l.city].filter(Boolean).join(", ")),
    el(
      "div",
      { class: "body" },
      el(
        "div",
        { class: "side" },
        el(
          "section",
          {},
          el(
            "p",
            { class: "who" },
            l.person
              ? [
                  "Ask for ",
                  el("b", { text: l.person }),
                  l.title ? `, ${l.title}` : "",
                ]
              : "No name found on their site.",
          ),
          el(
            "div",
            { class: "row" },
            l.phone &&
              link(
                `tel:${l.phone.replace(/[^\d+]/g, "")}`,
                `Call ${l.phone}`,
                "btn main",
              ),
            link(l.website, "Website", "btn"),
            people && link(people, "LinkedIn", "btn"),
          ),
        ),
        NEXT[l.stage].length > 0 &&
          el(
            "section",
            {},
            el("h3", { text: "What happened?" }),
            el(
              "div",
              { class: "row", id: "outcomes" },
              NEXT[l.stage].map((key) =>
                button(HAPPENED[key].text, () => happened(id, key)),
              ),
            ),
          ),
        l.stage === "won" &&
          el(
            "section",
            {},
            el("h3", { text: "Brief for production" }),
            el("p", {
              class: "say",
              id: "brief",
              tabindex: "-1",
              text: briefOf(l),
            }),
            copier(briefOf(l)),
          ),
        sample &&
          el(
            "section",
            {},
            el("h3", { text: "Show them" }),
            link(sample.url, sample.name),
            el("p", { class: "soft small", text: sample.note }),
          ),
        farthest(l) >= 2 || l.stage === "lost" ? lessonPart(l) : null,
        isOpen(l) && emailPart(l),
        words &&
          l.call &&
          el(
            "section",
            {},
            el("h3", { text: "On the phone" }),
            el("p", { class: "say", text: l.call }),
          ),
        words &&
          l.message &&
          el(
            "section",
            {},
            el("h3", { text: "In a message" }),
            el("p", { class: "say", text: l.message }),
            copier(l.message),
          ),
      ),
      el(
        "div",
        { class: "side" },
        el(
          "section",
          { class: "facts-form" },
          l.stage === "lost" &&
            pick(
              "Why not?",
              l.lost_reason ?? "",
              [["", "Choose a reason"], ...REASONS.map((r) => [r, r])],
              (r) => save(id, { lost_reason: r || null }, "Reason saved"),
              { id: "reason" },
            ),
          isOpen(l) &&
            l.stage !== "new" &&
            el(
              "label",
              { text: l.stage === "meeting" ? "Meeting on" : "Follow up on" },
              el("input", {
                id: "dueOn",
                type: "date",
                value: l.due ?? "",
                onchange: (e) =>
                  save(id, { due: e.target.value || null }, "Date saved"),
              }),
            ),
          el(
            "div",
            {},
            el(
              "label",
              { text: "Notes" },
              el("textarea", {
                id: "note",
                maxlength: 4000,
                value: draft || l.note || "",
                placeholder: "What did they say?",
                oninput: (e) => {
                  draft = e.target.value;
                },
              }),
            ),
            button(
              "Save notes",
              async () => {
                if (await save(id, { note: $("note").value }, "Notes saved"))
                  draft = "";
              },
              { style: "margin-top:8px" },
            ),
          ),
          el(
            "div",
            { class: "pair" },
            pick(
              "Owner",
              l.owner ?? "",
              [["", "Nobody yet"], ...team.map((t) => [t, t])],
              (owner) => again(save(id, { owner: owner || null })),
            ),
            pick(
              "Stage",
              l.stage,
              KEYS.map((k) => [k, label(k)]),
              (stage) => again(move(id, stage)),
            ),
            el(
              "label",
              { text: "Worth, in dollars" },
              el("input", {
                id: "worth",
                type: "number",
                min: 0,
                max: 10000000,
                step: 1,
                inputmode: "numeric",
                value: l.value ?? "",
                onchange: (e) =>
                  save(
                    id,
                    {
                      value:
                        Math.min(
                          1e7,
                          Math.max(0, Math.round(+e.target.value || 0)),
                        ) || null,
                    },
                    "Worth saved",
                  ),
              }),
            ),
          ),
        ),
        l.stage === "new" &&
          learned.ready &&
          rank(l, learned).because.length > 0 &&
          el(
            "section",
            { id: "because" },
            el("h3", {
              text:
                rank(l, learned).change > 0
                  ? "Worth contacting sooner"
                  : rank(l, learned).change < 0
                    ? "Less likely to answer"
                    : "How others like them went",
            }),
            patternList(rank(l, learned).because.slice(0, 4)),
          ),
        twins(l).length > 0 &&
          el(
            "section",
            {},
            el("h3", { text: "You may already know them" }),
            el(
              "ul",
              {},
              twins(l).map((t) =>
                el(
                  "li",
                  {},
                  `${t.name}, ${label(t.stage)}: `,
                  t.person === l.person
                    ? `also ${l.person}`
                    : "same email address",
                ),
              ),
            ),
          ),
        seenAt(l).length > 0 &&
          el(
            "section",
            {},
            el("h3", { text: "Seen on their website" }),
            el(
              "ul",
              {},
              seenAt(l).map((w) =>
                el(
                  "li",
                  {},
                  w.text,
                  el("br"),
                  link(
                    w.url,
                    String(w.url).replace(/^https?:\/\/(www\.)?|\/$/g, ""),
                    "small",
                  ),
                ),
              ),
            ),
          ),
        el(
          "section",
          {},
          el("h3", { text: "History" }),
          el(
            "ul",
            {},
            [...(l.log ?? [])]
              .reverse()
              .map((h) =>
                el(
                  "li",
                  {},
                  el("span", { class: "soft", text: `${day(h.at)}  ` }),
                  h.what ?? label(h.stage),
                  h.by && el("span", { class: "soft", text: `, ${h.by}` }),
                ),
              ),
          ),
        ),
        el(
          "div",
          {},
          button("Take off the board", async () => {
            if (await save(id, { stage: "removed" }, `${l.name} taken off`))
              $("box").close();
          }),
          el("p", {
            class: "soft small",
            text: "A new search will not bring it back.",
          }),
        ),
      ),
    ),
  );
}
/** Other cards with the same person or address: probably one owner. */
const twins = (l) => {
  const own = addressesOf(l).map(({ address }) => address);
  return [...leads.values()].filter(
    (t) =>
      t.id !== l.id &&
      ((l.person && t.person === l.person) ||
        addressesOf(t).some(({ address }) => own.includes(address))),
  );
};
const seenAt = (l) => {
  const named = (l.why ?? []).filter(
    ({ text }) => l.person && text.startsWith(l.person),
  );
  return [...named, ...factsOf(l, inDays(0))];
};

const patternList = (patterns) =>
  el(
    "ul",
    { class: "list" },
    patterns.map(({ trait, n, replied, won, points }) =>
      el(
        "li",
        {},
        el("b", {
          text: `${points > 0 ? "▲ " : points < 0 ? "▼ " : ""}${trait}`,
        }),
        el("span", {
          class: "soft",
          text: `${replied} of ${n} replied${won ? `, ${won} bought` : ""} (${points > 0 ? "+" : ""}${points})`,
        }),
      ),
    ),
  );

// ---------- What an outcome teaches ----------
const keepLearned = (id, values, done) =>
  save(id, { learned: { ...leads.get(id).learned, ...values } }, done);
function lessonPart(l) {
  const id = l.id,
    known = l.learned ?? {},
    won = l.stage === "won";
  return el(
    "section",
    { id: "lesson", class: "facts-form" },
    el("h3", {
      text: won
        ? "Why did they buy?"
        : l.stage === "lost"
          ? "What can we learn?"
          : "What made them answer?",
    }),
    el(
      "label",
      { text: "Their problem" },
      el(
        "select",
        {
          id: "l-problem",
          onchange: (e) =>
            keepLearned(id, { problem: e.target.value || null }, "Learned"),
        },
        ["", ...PROBLEMS].map((p) =>
          el("option", {
            value: p,
            text: p || "Not known yet",
            selected: p === (known.problem ?? ""),
          }),
        ),
      ),
    ),
    el(
      "label",
      { text: "In their words" },
      el("input", {
        id: "l-words",
        maxlength: 300,
        value: known.words ?? "",
        placeholder: "Our agency takes three weeks for one ad",
        onchange: (e) =>
          keepLearned(id, { words: e.target.value.trim() }, "Learned"),
      }),
    ),
    won &&
      el(
        "label",
        { text: "How did our ads do for them?" },
        el("input", {
          id: "l-result",
          maxlength: 300,
          value: known.result ?? "",
          placeholder: "Add it once the ads have run",
          // New words need a new yes.
          onchange: (e) => {
            $("l-agreed").checked = false;
            keepLearned(
              id,
              { result: e.target.value.trim(), agreed: false },
              "Learned",
            );
          },
        }),
      ),
    won &&
      el(
        "label",
        { class: "check" },
        el("input", {
          id: "l-agreed",
          type: "checkbox",
          checked: !!known.agreed,
          onchange: (e) =>
            keepLearned(
              id,
              { agreed: e.target.checked },
              e.target.checked
                ? "New emails may mention this result"
                : "New emails leave this out",
            ),
        }),
        "They agreed that we mention this",
      ),
  );
}

// ---------- The email on a card ----------
/** Saves a change to the email and draws it again. */
async function keepEmail(id, values, done) {
  const { email } = leads.get(id);
  const saved = await save(id, { email: { ...email, ...values } }, done);
  if (saved && open === id && $("box").open) drawBox();
  return saved;
}
/** Emails of ours that were answered: the best examples there are. */
const answered = () =>
  [...leads.values()]
    .filter((l) => farthest(l) >= 2 && l.email?.past?.length)
    .sort((a, b) => farthest(b) - farthest(a))
    .map((l) => l.email.past.at(-1));

/** Writes a draft and saves it. It never goes further than a draft. */
async function writeEmail(id, plain) {
  const l = leads.get(id),
    facts = factsOf(l, inDays(0));
  const drafted =
    plain || !backend.askClaude
      ? plainDraft(l, playbook)
      : readAnswer(
          await backend.askClaude(
            promptFor(l, playbook, facts, {
              examples: answered(),
              proven: provenOf([...leads.values()]),
              problems: problemsOf([...leads.values()]),
              angles: anglesOf([...leads.values()]),
            }),
          ),
          facts,
        );
  const now = leads.get(id);
  // Somebody wrote one meanwhile, or moved the card.
  if (!now || emailState(now) || !isOpen(now)) return false;
  return save(id, {
    email: {
      past: now.email?.past ?? [],
      ...drafted,
      to: now.email?.past?.at(-1)?.to ?? addressesOf(now)[0]?.address ?? "",
      state: "draft",
    },
  });
}
async function writeOne(id, plain) {
  if (writing) return toast("Another email is being written. One moment.");
  writing = id;
  drawBox();
  let wrong = "";
  try {
    await writeEmail(id, plain);
  } catch (error) {
    console.error(error);
    wrong = whyNot(error);
  }
  writing = null;
  draw();
  if (open === id && $("box").open) drawBox();
  if (wrong) toast(wrong);
}
const whyNot = ({ code, message }) =>
  code === "rate_limited"
    ? "Claude is busy. Try again in a few minutes."
    : code
      ? "Claude could not be asked here. Use the standard email instead."
      : message;

function emailPart(l) {
  const id = l.id,
    { email } = l,
    past = email?.past ?? [];
  const part = (...kids) =>
    el(
      "section",
      { id: "mail" },
      el("h3", { text: past.length ? "Next email" : "Email" }),
      kids,
      past.length > 0 &&
        el(
          "details",
          {},
          el("summary", {
            text: `${past.length} sent before, last on ${day(past.at(-1).at)}`,
          }),
          past.map((p) =>
            el("p", { class: "say", text: `${p.subject}\n\n${p.body}` }),
          ),
        ),
    );
  if (l.research?.refusesEmail)
    return part(
      el("p", {
        text: "Their website asks not to be sent sales email. Call them instead.",
      }),
    );
  if (writing === id)
    return part(el("p", { role: "status", text: "Writing the email…" }));
  if (!email?.state)
    return part(
      el(
        "div",
        { class: "row" },
        button(
          past.length ? "Write a follow-up" : "Write the email",
          () => writeOne(id),
          { class: "main" },
        ),
        backend.askClaude &&
          button("Use the standard one", () => writeOne(id, true)),
      ),
    );

  const facts = factsOf(l, inDays(0)),
    approved = email.state === "approved";
  if (approved)
    return part(
      el("p", { class: "soft small", text: `To ${email.to}` }),
      el("p", {
        class: "say",
        text: `${email.subject}\n\n${wholeText(email, playbook)}`,
      }),
      el("p", {
        class: "small",
        text: "Approved. It goes out only when you press Send in Gmail.",
      }),
      el(
        "div",
        { class: "row" },
        link(gmailLink(email, playbook), "Open in Gmail", "btn main"),
        copier(wholeText(email, playbook)),
        button("I sent it", () => sentIt(id)),
        button("Change it", () => keepEmail(id, { state: "draft" })),
      ),
    );

  const field = (name, key, tag, more) =>
    el(
      "label",
      { text: name },
      el(tag, {
        id: `email-${key}`,
        value: email[key] ?? "",
        // Saved as it is typed in, so that nothing is lost when the card closes.
        onchange: (e) =>
          save(id, {
            email: { ...leads.get(id).email, [key]: e.target.value.trim() },
          }),
        ...more,
      }),
    );
  const from = addressesOf(l).find(({ address }) => address === email.to);
  const stop = el("p", { class: "bad", role: "alert" });
  return part(
    el(
      "div",
      { class: "why" },
      el("b", { text: `Angle: ${ANGLES[email.angle]}` }),
      email.reason && el("p", { text: email.reason }),
      email.basis?.length > 0 &&
        el(
          "p",
          { class: "small" },
          "Based on: ",
          email.basis
            .map(({ text, url }, i) => [i ? "; " : "", link(url, text) || text])
            .flat(),
        ),
      el("p", {
        class: "soft small",
        text:
          email.by === "Claude"
            ? "Written by Claude. Read it before you approve it."
            : "The standard email, the same for everybody.",
      }),
    ),
    field("To", "to", "input", {
      type: "email",
      maxlength: 200,
      list: "addresses",
      placeholder: "No address found on their site",
    }),
    el(
      "datalist",
      { id: "addresses" },
      addressesOf(l).map(({ address }) => el("option", { value: address })),
    ),
    from &&
      el("p", { class: "small" }, link(from.url, "Where they publish it")),
    field("Subject", "subject", "input", { maxlength: 150 }),
    field("Text", "body", "textarea", { maxlength: 3000, class: "long" }),
    warningsOf(l, email, playbook, facts, provenOf([...leads.values()])).map(
      (text) => el("p", { class: "bad small", text }),
    ),
    el(
      "div",
      { class: "row" },
      button(
        "Approve",
        () => {
          const now = {
            ...leads.get(id).email,
            to: $("email-to").value.trim(),
            subject: $("email-subject").value.trim(),
            body: $("email-body").value.trim(),
          };
          stop.textContent = missingFrom(now, playbook);
          if (!stop.textContent)
            keepEmail(id, { ...now, state: "approved" }, "Approved");
        },
        { class: "main" },
      ),
      button("Throw away", () =>
        keepEmail(id, { state: null }, "Thrown away. Nothing was sent"),
      ),
    ),
    stop,
  );
}
/** A person says they sent it: it goes into the history and the follow-up gets its date. */
async function sentIt(id) {
  const l = leads.get(id),
    { to, subject, body, angle, past = [] } = l.email;
  const due = inDays(EMAIL_DAYS);
  if (
    await save(
      id,
      {
        stage: l.stage === "new" ? "contacted" : l.stage,
        // A meeting keeps its day.
        ...(l.stage !== "meeting" && { due }),
        note: $("note")?.value ?? l.note,
        happened: "Sent an email",
        email: {
          state: null,
          past: [
            ...past,
            { at: new Date().toISOString(), to, subject, body, angle },
          ],
        },
      },
      l.stage === "meeting"
        ? "Sent. The meeting day stays"
        : `Sent. ${dateText({ stage: "contacted", due })}`,
    )
  ) {
    draft = "";
    $("box").close();
  }
}

// ---------- Emails: what is waiting, in the order to do it ----------
const AT_ONCE = 5;
let bulk = null;
function drawEmails() {
  const all = [...leads.values()].filter((l) => !ui.who || l.owner === ui.who);
  const best = (a, b) => worthOf(b) - worthOf(a);
  const check = all.filter((l) => emailState(l) === "draft").sort(best),
    send = all.filter((l) => emailState(l) === "approved").sort(best),
    follow = all.filter(
      (l) => canWrite(l) && l.email?.past?.length && isDue(l),
    ),
    next = all
      .filter((l) => l.stage === "new" && canWrite(l) && addressesOf(l).length)
      .sort(best);
  const waiting = check.length + send.length + follow.length;
  $("toEmails").textContent = waiting ? `Emails: ${waiting}` : "Emails";
  if (view !== "emails") return;
  const row = (what) => (l) =>
    el(
      "li",
      {},
      button("", () => showEmail(l.id), { "aria-label": `Open ${l.name}` }),
      el("b", { text: l.name }),
      el("span", { class: "soft", text: what(l) }),
    );
  const group = (title, about, list, what, more) =>
    el(
      "section",
      {},
      el("h2", {}, title, el("span", { class: "soft", text: list.length })),
      el("p", { class: "soft", text: about }),
      more,
      list.length > 0 &&
        el("ul", { class: "list" }, list.slice(0, SHOWN).map(row(what))),
      list.length > SHOWN &&
        el("p", {
          class: "soft small",
          text: `And ${list.length - SHOWN} more`,
        }),
    );
  const n = Math.min(AT_ONCE, next.length);
  $("emails").replaceChildren(
    group(
      "To check",
      "Read it, change it, approve it or throw it away.",
      check,
      (l) => l.email.subject,
    ),
    group(
      "Approved",
      "Open it in Gmail, send it, then press “I sent it”.",
      send,
      (l) => `To ${l.email.to}`,
    ),
    group(
      "Follow-up due",
      "They were emailed and did not answer yet.",
      follow,
      (l) => dateText(l),
    ),
    group(
      "Next to write",
      "New leads with an address on their own website, best first.",
      next,
      (l) => [l.person, l.kind].filter(Boolean).join(", "),
      n > 0 &&
        el(
          "div",
          { class: "row" },
          button(
            bulk ? "Stop" : `Write ${n === 1 ? "one draft" : `${n} drafts`}`,
            () => (bulk ? (bulk.stop = true) : writeSome(next.slice(0, n))),
            { class: "main", disabled: !bulk && !!writing },
          ),
          bulk && el("span", { role: "status", text: bulk.text }),
        ),
    ),
  );
}
const showEmail = (id) => {
  show(id);
  $("mail")?.scrollIntoView({ block: "center" });
};
async function writeSome(list) {
  if (writing) return;
  bulk = { stop: false, text: "" };
  let done = 0;
  for (const l of list) {
    if (bulk.stop) break;
    bulk.text = `Writing to ${l.name}, ${done + 1} of ${list.length}`;
    writing = l.id;
    draw();
    try {
      await writeEmail(l.id);
      done++;
    } catch (error) {
      console.error(error);
      toast(whyNot(error));
      break;
    }
  }
  bulk = writing = null;
  draw();
  if (done) toast(`${done} ready to check. Nothing was sent`);
}

// ---------- Learning: what came back, and what every email is written from ----------
let suggested = null;
function drawLearning() {
  for (const key of Object.keys(PLAYBOOK)) $(`p-${key}`).value = playbook[key];
  const all = [...leads.values()],
    told = toldOf(all).length;
  const counted = (title, list, text) =>
    list.length > 0 &&
    el(
      "section",
      {},
      el("h2", { text: title }),
      el(
        "ul",
        { class: "list" },
        list.map((x) =>
          el(
            "li",
            {},
            el("b", { text: x.text }),
            el("span", { class: "soft", text: text(x) }),
          ),
        ),
      ),
    );
  const good = learned.patterns.filter(({ points }) => points > 0),
    poor = learned.patterns.filter(({ points }) => points < 0).reverse();
  $("results").replaceChildren(
    el(
      "section",
      {},
      el("h2", { text: "Who is worth contacting" }),
      el("p", {
        class: "soft",
        text: learned.ready
          ? `Counted from ${learned.known} businesses that answered, said no or stayed silent for a week. New leads are ordered by this.`
          : `${learned.known} of ${LEARNS_FROM} outcomes so far. From ${LEARNS_FROM}, new leads are ordered by what worked. Until then the order comes from what is on their website.`,
      }),
      learned.ready &&
        !good.length &&
        !poor.length &&
        el("p", { text: "No kind of business stands out yet." }),
      learned.ready && good.length > 0 && patternList(good.slice(0, 6)),
      learned.ready && poor.length > 0 && el("h3", { text: "Answer less" }),
      learned.ready && poor.length > 0 && patternList(poor.slice(0, 4)),
    ),
    ...[
      counted(
        "Which sales angle works",
        anglesOf(all),
        ({ n, replied, won }) => `${n} emailed, ${replied} replied, ${won} won`,
      ),
      counted(
        "Problems they tell us about",
        problemsOf(all),
        ({ n }) => `${n}`,
      ),
      counted("Why people said no", refusalsOf(all), ({ n }) => `${n}`),
    ].filter(Boolean),
    el(
      "section",
      {},
      el("h2", { text: "New lessons" }),
      el("p", {
        class: "soft",
        text:
          told < 3
            ? `Needs 3 cards where somebody filled in why they answered, bought or said no. ${told} so far.`
            : backend.askClaude
              ? `Claude looks for patterns in ${told} outcomes. You decide what goes into the playbook.`
              : "Read the outcomes above and add what you learn to the playbook.",
      }),
      told >= 3 &&
        backend.askClaude &&
        el(
          "div",
          {},
          button("Find lessons", findLessons, {
            id: "findLessons",
            class: "main",
          }),
        ),
      suggested &&
        !suggested.length &&
        el("p", { text: "No pattern that two outcomes agree on yet." }),
      suggested?.length > 0 &&
        el(
          "ul",
          { class: "list plain" },
          suggested.map((lesson) =>
            el(
              "li",
              {},
              el("b", { text: lesson.text }),
              el("span", {
                class: "soft",
                text: `From ${lesson.from.map(({ name }) => name).join(", ")}`,
              }),
              el(
                "div",
                { class: "row" },
                button("Add to playbook", () => answerLesson(lesson, true)),
                button("No", () => answerLesson(lesson, false)),
              ),
            ),
          ),
        ),
    ),
  );
}
async function findLessons() {
  const b = $("findLessons");
  b.disabled = true;
  b.textContent = "Reading the outcomes…";
  try {
    const { told, prompt } = lessonsPrompt([...leads.values()], playbook);
    suggested = readLessons(await backend.askClaude(prompt), told);
  } catch (error) {
    console.error(error);
    toast(
      error.code === "rate_limited"
        ? "Claude is busy. Try again in a few minutes."
        : "Claude could not be asked. Try again later.",
    );
  }
  drawLearning();
}
async function answerLesson(lesson, yes) {
  if (
    yes &&
    !(await savePlaybook(
      {
        ...playbook,
        lessons: [playbook.lessons, lesson.text].filter(Boolean).join("\n"),
      },
      "Added. The next emails use it",
    ))
  )
    return;
  suggested = suggested.filter((l) => l !== lesson);
  if (!suggested.length) suggested = null;
  drawLearning();
}
async function savePlaybook(values, done) {
  try {
    await backend.savePlaybook(values);
    playbook = values;
    toast(done);
    return true;
  } catch (error) {
    console.error(error);
    toast("That was not saved. Try again.");
    return false;
  }
}
$("book").onsubmit = (e) => {
  e.preventDefault();
  savePlaybook(
    Object.fromEntries(
      Object.keys(PLAYBOOK).map((key) => [key, $(`p-${key}`).value.trim()]),
    ),
    "Playbook saved",
  );
};
const VIEWS = {
  pipeline: "toPipeline",
  emails: "toEmails",
  learning: "toLearning",
};
function go(to) {
  view = to;
  for (const [name, tab] of Object.entries(VIEWS)) {
    $(name).hidden = name !== to;
    name === to
      ? $(tab).setAttribute("aria-current", "page")
      : $(tab).removeAttribute("aria-current");
  }
  draw();
  if (to === "learning" && ready) drawLearning();
}
for (const [name, tab] of Object.entries(VIEWS))
  $(tab).onclick = () => go(name);

/** A small form in the dialog. `then` gives the message to show, or throws. */
function form(title, action, fields, then) {
  open = null;
  const wrong = el("p", { class: "bad", role: "alert" });
  $("box").replaceChildren(
    head(title),
    el(
      "form",
      {
        class: "body",
        onsubmit: async (e) => {
          e.preventDefault();
          wrong.textContent = "";
          try {
            const said = await then((id) => $(id).value.trim());
            $("box").close();
            toast(said);
          } catch (error) {
            wrong.textContent = error.message;
          }
        },
      },
      fields.map(([id, text, more]) =>
        el("label", { text }, el("input", { id, maxlength: 200, ...more })),
      ),
      el(
        "div",
        { style: "align-self:end" },
        el("button", { class: "main", text: action }),
        wrong,
      ),
    ),
  );
  $("box").showModal();
}

// ---------- Finding leads ----------
function openFinder() {
  const kinds = Map.groupBy(
    [...leads.values()].filter(({ kind }) => kind),
    ({ kind }) => kind,
  );
  const rows = [...kinds]
    .map(([kind, all]) => {
      const far = all.map(farthest),
        n = (at) => far.filter((f) => f >= at).length;
      return { kind, tried: n(1), replied: n(2), won: n(4) };
    })
    .filter(({ tried }) => tried)
    .sort(
      (a, b) =>
        b.won / b.tried - a.won / a.tried ||
        b.replied / b.tried - a.replied / a.tried,
    );
  $("learned").hidden = !rows.length;
  $("learned")
    .querySelector("ul")
    .replaceChildren(
      ...rows.map(({ kind, tried, replied, won }) =>
        el(
          "li",
          {},
          el("b", { text: kind }),
          el("span", {
            class: "soft",
            text: `${tried} contacted, ${replied} replied, ${won} won`,
          }),
        ),
      ),
    );
  $("finder").showModal();
}
$("finderClose").onclick = () => $("finder").close();
$("stop").onclick = () => {
  if (searching) searching.stop = true;
  $("stop").hidden = true;
};
const busy = (on) => {
  $("stop").hidden = !on;
  for (const b of document.querySelectorAll("#search button,#paste button"))
    b.disabled = on;
};

/** Reads the websites a few at a time, and puts each lead on the board as soon as it is read. */
async function run(kind, find, most, onlyNamed) {
  if (searching) return;
  const job = (searching = { stop: false }),
    n = { added: 0, had: 0, unnamed: 0, failed: 0 };
  $("progress").hidden = false;
  $("found").replaceChildren();
  $("state").textContent = "Looking for businesses. This can take a minute.";
  busy(true);
  const summary = () =>
    [
      `${n.added} added to New lead`,
      n.had && `${n.had} already there`,
      n.unnamed && `${n.unnamed} without a named person`,
      n.failed && `${n.failed} could not be read`,
    ]
      .filter(Boolean)
      .join(", ");
  try {
    const { place, businesses } = await find();
    // A list made before says what was seen, so the best can be read first.
    if (!backend.readsTheWeb)
      businesses.sort((a, b) => worthOf(b) - worthOf(a));
    const queue = businesses.filter(({ website }) => {
      const had = known.has(siteOf(website));
      if (had) n.had++;
      return !had;
    });
    if (!businesses.length) {
      $("state").textContent =
        `Nothing of that kind with a website is listed ${place ? `around ${place}` : "there"}. Try a bigger town or another kind.`;
      return;
    }
    let reading = 0;
    const tell = () => {
      $("state").textContent =
        `${place ? `${businesses.length} found around ${place}. ` : ""}${summary()}.${queue.length && !job.stop ? " Reading more." : ""}`;
    };
    tell();
    await Promise.all(
      Array.from({ length: TOGETHER }, async () => {
        // Websites being read count too, so that no more are added than somebody asked for.
        while (!job.stop) {
          if (n.added >= most || !queue.length) return;
          if (n.added + reading >= most) {
            await new Promise((go) => setTimeout(go, 200));
            continue;
          }
          const business = queue.shift();
          reading++;
          const what = el("span", { class: "soft", text: "Reading" }),
            who = el("b", {
              text:
                business.name ?? business.website.replace(/^https?:\/\//, ""),
            });
          $("found").prepend(el("li", {}, who, what));
          try {
            const lead = await backend.read(kind, business);
            if (onlyNamed && !lead.person) {
              n.unnamed++;
              what.textContent = "Not added: no name found";
            } else {
              const [row] = await put([
                Object.fromEntries(FIELDS.map((k) => [k, lead[k] ?? null])),
              ]);
              if (row) {
                n.added++;
                who.textContent = row.name;
                what.textContent = row.person
                  ? `Added. Ask for ${row.person}`
                  : "Added. No name found on their site";
              } else {
                n.had++;
                what.textContent = "Already there";
              }
            }
          } catch (error) {
            n.failed++;
            what.textContent = `Not added: ${error.message}`;
            if (error.stop) job.stop = true;
          }
          reading--;
          tell();
        }
      }),
    );
    $("state").textContent =
      `Done. ${summary()}.${!queue.length && n.added < most ? " That was everything listed there." : ""}`;
  } catch (error) {
    $("state").textContent = error.message;
  } finally {
    searching = null;
    busy(false);
  }
}
$("search").onsubmit = (e) => {
  e.preventDefault();
  Object.assign(ui, {
    kind: $("kind").value,
    town: $("town").value.trim(),
    country: $("country").value,
  });
  keep();
  const { kind, town, country } = ui;
  run(
    kind,
    () => backend.find(kind, town, country),
    +$("many").value,
    $("named").checked,
  );
};
$("paste").onsubmit = (e) => {
  e.preventDefault();
  const sites = [
    ...new Set(
      $("sites")
        .value.split(/[\s,]+/)
        .filter((s) => /^(https?:\/\/)?[^/\s]+\.[a-z]{2,}/i.test(s)),
    ),
  ].slice(0, MOST_PASTED);
  if (!sites.length) return toast("No website address was found in that.");
  const businesses = sites.map((s) => ({
    name: null,
    website: /^https?:\/\//i.test(s) ? s : `https://${s}`,
    phone: null,
    city: null,
    country: null,
    locations: 1,
    source: "Pasted by hand",
  }));
  run(null, async () => ({ place: "", businesses }), MOST_PASTED, false);
};
$("file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const rows = JSON.parse(await file.text()).map((l) => ({
      ...Object.fromEntries(FIELDS.map((k) => [k, l[k] ?? null])),
      site: siteOf(l.website) || null,
      source: l.source ?? "First Sales board",
      why: l.why ?? [],
      stage: KEYS.includes(l.stage) ? l.stage : "new",
      due: l.due ?? null,
      value: l.value ?? null,
      note: l.note ?? "",
      owner: team.includes(l.owner) ? l.owner : null,
    }));
    const unique = [...new Map(rows.map((r) => [r.site ?? r, r])).values()];
    let added = 0;
    for (let at = 0; at < unique.length; at += 100)
      added += (await put(unique.slice(at, at + 100))).length;
    toast(`${added} added, ${rows.length - added} already there`);
  } catch (error) {
    console.error(error);
    toast(
      "That file could not be brought in. It must be a leads file from the first Sales board.",
    );
  }
  e.target.value = "";
};
$("add").onclick = () => {
  $("finder").close();
  form(
    "Add a lead",
    "Add to New lead",
    [
      ["fName", "Business", { required: true }],
      ["fPerson", "Person"],
      ["fPhone", "Phone"],
      ["fWeb", "Website"],
      ["fCity", "City"],
    ],
    async (v) => {
      const web =
        v("fWeb") &&
        (/^https?:\/\//i.test(v("fWeb")) ? v("fWeb") : `https://${v("fWeb")}`);
      if (web && !siteOf(web).includes("."))
        throw Error("That is not a website address.");
      const [row] = await put([
        {
          name: v("fName"),
          person: v("fPerson") || null,
          phone: v("fPhone") || null,
          website: web || null,
          site: siteOf(web) || null,
          city: v("fCity") || null,
          source: "Added by hand",
        },
      ]);
      if (!row) throw Error("A lead with this website was added before.");
      return `${row.name} added`;
    },
  );
};

// ---------- Starting ----------
async function enter() {
  const session = await backend.whoIsIt();
  $("signin").hidden = !!session;
  if (!session) return;
  ({ me, team } = session);
  if (backend.hasAccounts) {
    $("me").textContent = me ?? "Sign out";
    $("me").hidden = false;
  }
  if (backend.hasAccounts && !me)
    return problem(
      "You are signed in, but not on the team yet. Ask whoever set this up to add you.",
    );
  $("who").replaceChildren(
    el("option", { value: "", text: "Everybody’s leads" }),
    ...team.map((t) => el("option", { value: t, text: `${t}’s leads` })),
  );
  if (!team.includes(ui.who)) ui.who = "";
  $("who").value = ui.who;
  $("tabs").hidden = false;
  go("pipeline");
  await load();
  backend.watch(load);
}
$("signin").onsubmit = async (e) => {
  e.preventDefault();
  problem();
  try {
    await backend.signIn($("email").value.trim(), $("password").value);
    await enter();
  } catch (error) {
    problem(error.message);
  }
  $("password").value = "";
};
const leave = async () => {
  await backend.signOut();
  location.reload();
};
$("me").onclick = () => {
  if (!me) return leave();
  form(
    me,
    "Change password",
    [
      [
        "newPassword",
        "New password, 12 letters or more",
        {
          type: "password",
          minlength: 12,
          required: true,
          autocomplete: "new-password",
        },
      ],
    ],
    async () => {
      await backend.changePassword($("newPassword").value);
      return "Password changed";
    },
  );
  $("box").querySelector(".body").append(button("Sign out", leave));
};

async function start() {
  const { kinds, countries } = await backend.connect();
  ui.q = "";
  for (const [id, list] of [
    ["kind", kinds],
    ["country", countries],
  ]) {
    $(id).replaceChildren(
      ...list.map(([k, t]) => el("option", { value: k, text: t })),
    );
    if (list.some(([k]) => k === ui[id])) $(id).value = ui[id];
  }
  $("town").value = ui.town;
  $("town").required = backend.readsTheWeb;
  for (const id of ["townLabel", "pasting", "bringing", "credit"])
    $(id).hidden = !backend.readsTheWeb;
  await enter();
}
start().catch((error) => {
  console.error(error);
  problem(error.message || "The page could not start. Reload it.");
});
