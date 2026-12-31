import * as backend from "./backend.js";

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
  e.append(...kids.flat().filter(Boolean));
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
/** How far a lead has ever come, whatever became of it. Anything that happened means they were contacted. */
const farthest = (l) =>
  Math.max(
    WAY.indexOf(l.stage),
    ...(l.log ?? []).map(({ stage, what }) =>
      Math.max(WAY.indexOf(stage), what ? 1 : 0),
    ),
  );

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
    rows = await backend.load();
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
        (a.stage === "new" && (b.score ?? 0) - (a.score ?? 0)) ||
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
        l.why?.length > 0 &&
          el(
            "section",
            {},
            el("h3", { text: "Seen on their website" }),
            el(
              "ul",
              {},
              l.why.map((w) =>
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
  $("pipeline").hidden = false;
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
