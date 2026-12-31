// ---------- Settings: change the stages here, and in supabase/schema.sql ----------
const STAGES = [
  ["new", "New lead"],
  ["contacted", "Contacted"],
  ["replied", "Replied"],
  ["meeting", "Meeting"],
  ["won", "Won"],
  ["lost", "Lost"],
];
/** Days until the first follow-up, once somebody has been contacted. */
const FOLLOW_UP = 3;
/** Websites read at the same time. */
const TOGETHER = 4;
const MOST_PASTED = 50;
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
const label = (stage) =>
  STAGES.find(([key]) => key === stage)?.[1] ?? "Taken off";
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
const isOpen = (l) => l.stage !== "won" && l.stage !== "lost";
const isDue = (l) => isOpen(l) && !!l.due && l.due <= inDays(0);
const dueText = ({ due }) =>
  due < inDays(0)
    ? `Overdue, ${day(`${due}T12:00`)}`
    : due === inDays(0)
      ? "Follow up today"
      : `Follow up ${day(`${due}T12:00`)}`;
const money = (n) => `$${Math.round(n).toLocaleString("en-CA")}`;
const problem = (text = "") => {
  $("problem").textContent = text;
};
let timer;
const toast = (text) => {
  clearTimeout(timer);
  $("toast").textContent = text;
  $("toast").hidden = false;
  timer = setTimeout(() => ($("toast").hidden = true), 3500);
};

// ---------- State ----------
let db,
  team = [],
  me = null,
  leads = new Map(),
  known = new Set(),
  ready = false,
  open = null,
  draft = "",
  dueOnly = false,
  searching = null;
let ui = { page: "board", who: "", kind: "", town: "", country: "" };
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

// ---------- The database ----------
let saving = 0;
async function load() {
  const before = saving,
    rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("leads")
      .select("*")
      .order("id")
      .range(from, from + 999);
    if (error) {
      console.error(error);
      return problem("The board could not be loaded. Check your connection.");
    }
    rows.push(...data);
    if (data.length < 1000) break;
  }
  // What was asked before somebody saved is already old.
  if (before !== saving) return;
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
async function save(id, change, done) {
  const before = leads.get(id);
  if (!before) return false;
  saving++;
  problem();
  change.stage === "removed"
    ? leads.delete(id)
    : leads.set(id, { ...before, ...change });
  draw();
  const { data, error } = await db
    .from("leads")
    .update(change)
    .eq("id", id)
    .select();
  saving++;
  const row = data?.[0];
  if (error || !row) {
    console.error(error);
    leads.set(id, before);
    problem("That was not saved. Try again.");
  } else {
    if (row.stage !== "removed") leads.set(id, row);
    if (done) toast(done);
  }
  draw();
  return !error && !!row;
}
const move = (id, stage) => {
  const l = leads.get(id);
  if (l && l.stage !== stage)
    return save(
      id,
      {
        stage,
        ...(stage === "contacted" && !l.due && { due: inDays(FOLLOW_UP) }),
      },
      `${l.name}: ${label(stage)}`,
    );
};
/** Adds what is not there yet. The database refuses a website it already has. */
async function put(rows) {
  const { data, error } = await db
    .from("leads")
    .upsert(rows, { onConflict: "site", ignoreDuplicates: true })
    .select();
  if (error) {
    console.error(error);
    throw Error("The database did not take it.");
  }
  saving++;
  for (const row of data) {
    leads.set(row.id, row);
    known.add(row.site);
  }
  draw();
  return data;
}

// ---------- Board ----------
function drawBoard() {
  const owned = [...leads.values()].filter(
      (l) => !ui.who || l.owner === ui.who,
    ),
    waiting = owned.filter(isDue).length;
  if (!waiting) dueOnly = false;
  $("due").textContent = dueOnly
    ? "Show everyone"
    : `Follow up now: ${waiting}`;
  $("due").disabled = !waiting;
  $("due").setAttribute("aria-pressed", dueOnly);
  const date = (l) => (isOpen(l) && l.due) || "9";
  const all = owned
    .filter((l) => !dueOnly || isDue(l))
    .sort(
      (a, b) =>
        date(a).localeCompare(date(b)) ||
        (a.stage === "new" && (b.score ?? 0) - (a.score ?? 0)) ||
        b.moved_at.localeCompare(a.moved_at),
    );
  const left = $("board").scrollLeft;
  $("board").replaceChildren(
    ...STAGES.map(([stage, name], i) => {
      const mine = all.filter((l) => l.stage === stage),
        next = i < 4 && STAGES[i + 1],
        worth = mine.reduce((n, l) => n + (l.value ?? 0), 0);
      const col = el(
        "section",
        { class: "col", "data-stage": stage },
        el(
          "h3",
          {},
          el("span", { text: name }),
          el("span", { class: "soft", text: mine.length }),
        ),
        worth > 0 &&
          el("p", {
            class: "hint",
            style: "margin:-10px 0 6px",
            text: money(worth),
          }),
        mine.map((l) => {
          const card = el(
            "div",
            { class: "lead", draggable: "true" },
            el(
              "button",
              { type: "button", class: "open", onclick: () => show(l.id) },
              el("b", { text: l.name }),
              el("span", {
                class: "soft small",
                text: [l.person ?? l.city, l.owner && `${l.owner}’s`]
                  .filter(Boolean)
                  .join(", "),
              }),
              isOpen(l) &&
                l.due &&
                el("span", {
                  class: `tag small${isDue(l) ? " late" : ""}`,
                  text: dueText(l),
                }),
              l.value > 0 &&
                el("span", { class: "tag small", text: money(l.value) }),
            ),
            next &&
              el("button", {
                type: "button",
                class: "next",
                text: `Move to ${next[1]}`,
                "aria-label": `Move ${l.name} to ${next[1]}`,
                onclick: () => move(l.id, next[0]),
              }),
          );
          card.ondragstart = (e) => {
            e.dataTransfer.setData("text/plain", l.id);
            card.classList.add("drag");
          };
          card.ondragend = () => card.classList.remove("drag");
          return card;
        }),
        !mine.length &&
          (stage === "new" && ready && !leads.size
            ? el(
                "div",
                { class: "hint" },
                el("p", { text: "No leads yet.", style: "margin-bottom:8px" }),
                el("button", {
                  type: "button",
                  class: "main",
                  text: "Find leads",
                  onclick: () => go("find"),
                }),
              )
            : el("p", { class: "hint", text: "Nobody here" })),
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
        move(e.dataTransfer.getData("text/plain"), stage);
      };
      return col;
    }),
  );
  $("board").scrollLeft = left;
}
$("due").onclick = () => {
  dueOnly = !dueOnly;
  drawBoard();
};

// ---------- Find leads ----------
async function ask(path, body) {
  const { data } = await db.auth.getSession();
  const answer = await fetch(path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${data.session?.access_token ?? ""}`,
    },
    body: JSON.stringify(body),
  });
  const said = await answer.json().catch(() => ({}));
  if (!answer.ok)
    throw Object.assign(Error(said.error ?? "That did not work. Try again."), {
      status: answer.status,
    });
  return said;
}

/** Reads the websites a few at a time, and puts each lead on the board as soon as it is read. */
async function run(kind, find, most, onlyNamed) {
  if (searching) return;
  const job = (searching = { stop: false });
  const n = { added: 0, had: 0, unnamed: 0, failed: 0 };
  problem();
  $("progress").hidden = false;
  $("found").replaceChildren();
  $("state").textContent = "Looking for businesses. This can take a minute.";
  busy(true);
  const summary = () =>
    [
      `${n.added} added to the board`,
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
        `Nothing of that kind with a website is listed around ${place}. Try a bigger town or another kind.`;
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
            who = el("span", {
              text:
                business.name ?? business.website.replace(/^https?:\/\//, ""),
            });
          $("found").prepend(el("li", {}, who, what));
          try {
            const lead = await ask("/api/read", { kind, business });
            if (onlyNamed && !lead.person) {
              n.unnamed++;
              what.textContent = "Not added: no name found";
            } else {
              const [row] = await put([
                Object.fromEntries(FIELDS.map((k) => [k, lead[k] ?? null])),
              ]);
              if (row) {
                n.added++;
                who.replaceWith(
                  el("button", {
                    type: "button",
                    text: row.name,
                    onclick: () => show(row.id),
                  }),
                );
                what.textContent = `Added${row.person ? `. Ask for ${row.person}` : ". No name found on their site"}`;
              } else {
                n.had++;
                what.textContent = "Already on the board";
              }
            }
          } catch (error) {
            n.failed++;
            what.textContent = `Not added: ${error.message}`;
            if ([401, 403, 503].includes(error.status)) {
              job.stop = true;
              problem(error.message);
            }
          }
          reading--;
          tell();
        }
      }),
    );
    $("state").textContent =
      `Done. ${summary()}.${!queue.length && n.added < most ? " That was everything listed there." : ""}`;
  } catch (error) {
    $("state").textContent = "";
    problem(error.message);
  } finally {
    searching = null;
    busy(false);
  }
}
const busy = (on) => {
  $("stop").hidden = !on;
  for (const b of document.querySelectorAll("#search button,#paste button"))
    b.disabled = on;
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
$("stop").onclick = () => {
  if (searching) searching.stop = true;
  $("stop").hidden = true;
};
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
    () => ask("/api/find", { kind, town, country }),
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
  if (!sites.length) return problem("No website address was found in that.");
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
  problem();
  try {
    const rows = JSON.parse(await file.text()).map((l) => ({
      ...Object.fromEntries(FIELDS.map((k) => [k, l[k] ?? null])),
      site: siteOf(l.website) || null,
      source: l.source ?? "First Sales board",
      why: l.why ?? [],
      stage: l.stage ?? "new",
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
    problem(
      "That file could not be brought in. It must be a leads file from the first Sales board.",
    );
  }
  e.target.value = "";
};

// ---------- One lead ----------
const head = (name, under) =>
  el(
    "div",
    { class: "dhead" },
    el(
      "div",
      {},
      el("h2", { id: "boxName", text: name }),
      under && el("p", { text: under, style: "margin-top:4px;color:#c8d2e6" }),
    ),
    el("button", {
      type: "button",
      text: "Close",
      onclick: () => $("box").close(),
    }),
  );
function show(id) {
  open = id;
  draft = "";
  drawBox();
  if (!$("box").open && leads.has(id)) $("box").showModal();
  $("box").scrollTop = 0;
}
function drawBox() {
  const l = leads.get(open),
    id = open;
  if (!l) return $("box").close();
  const set = async (change, done) => {
    const kept = draft;
    await save(id, change, done);
    if (open === id && $("box").open) {
      draft = kept;
      drawBox();
    }
  };
  const pick = (name, value, options, then) =>
    el(
      "label",
      { text: name },
      el(
        "select",
        { onchange: (e) => then(e.target.value) },
        options.map(([k, t]) =>
          el("option", { value: k, text: t, selected: k === value }),
        ),
      ),
    );
  const copy = el("button", {
    type: "button",
    text: "Copy",
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(l.message);
        copy.textContent = "Copied";
      } catch {
        copy.textContent = "Select the text to copy it";
      }
    },
  });
  const people =
    l.person &&
    `https://www.linkedin.com/search/results/people/?${new URLSearchParams({ keywords: `${l.person} ${l.name}` })}`;
  $("box").replaceChildren(
    head(l.name, [l.kind, l.city].filter(Boolean).join(", ")),
    el(
      "div",
      { class: "body" },
      el(
        "div",
        { style: "display:grid;gap:22px;align-content:start" },
        el(
          "section",
          {},
          l.person
            ? el(
                "p",
                { style: "margin-bottom:10px" },
                "Ask for ",
                el("b", { text: l.person }),
                l.title ? `, ${l.title}` : "",
              )
            : el("p", {
                class: "soft",
                style: "margin-bottom:10px",
                text: "No name found on their site.",
              }),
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
        l.call &&
          el(
            "section",
            {},
            el("h3", { text: "On the phone" }),
            el("p", { class: "say", text: l.call }),
          ),
        l.message &&
          el(
            "section",
            {},
            el("h3", { text: "In a message" }),
            el("p", { class: "say", text: l.message }),
            copy,
          ),
      ),
      el(
        "div",
        { style: "display:grid;gap:22px;align-content:start" },
        el(
          "section",
          { style: "display:grid;gap:12px" },
          pick("Stage", l.stage, STAGES, async (stage) => {
            const kept = draft;
            await move(id, stage);
            draft = kept;
            if (open === id) drawBox();
          }),
          pick(
            "Owner",
            l.owner ?? "",
            [["", "Nobody yet"], ...team.map((t) => [t, t])],
            (owner) => set({ owner: owner || null }),
          ),
          isOpen(l) &&
            el(
              "label",
              { text: "Follow up on" },
              el("input", {
                id: "dueOn",
                type: "date",
                value: l.due ?? "",
                onchange: (e) =>
                  save(
                    id,
                    { due: e.target.value || null },
                    e.target.value
                      ? "Follow-up date saved"
                      : "Follow-up date removed",
                  ),
              }),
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
          el(
            "div",
            {},
            el("h3", { text: "Notes" }),
            el("textarea", {
              id: "note",
              maxlength: 4000,
              value: draft || l.note,
              "aria-label": "Notes",
              placeholder: "What did they say?",
              oninput: (e) => {
                draft = e.target.value;
              },
            }),
            el("button", {
              type: "button",
              class: "main",
              style: "margin-top:8px",
              text: "Save notes",
              onclick: async () => {
                if (await save(id, { note: $("note").value }, "Notes saved"))
                  draft = "";
              },
            }),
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
            [...l.log]
              .reverse()
              .map((h) =>
                el(
                  "li",
                  {},
                  el("span", { class: "soft", text: `${day(h.at)}  ` }),
                  label(h.stage),
                  h.by && el("span", { class: "soft", text: `, ${h.by}` }),
                ),
              ),
          ),
        ),
        el("button", {
          type: "button",
          text: "Take off the board",
          onclick: async () => {
            if (await save(id, { stage: "removed" }, `${l.name} taken off`))
              $("box").close();
          },
        }),
        el("p", {
          class: "soft small",
          style: "margin-top:-14px",
          text: "A new search will not bring it back.",
        }),
      ),
    ),
  );
}
/** A small form in the dialog. `then` gives the message to show, or throws. */
function form(title, button, fields, then) {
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
            toast(await then((id) => $(id).value.trim()));
            $("box").close();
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
        el("button", { class: "main", text: button }),
        wrong,
      ),
    ),
  );
  $("box").showModal();
}
$("add").onclick = () =>
  form(
    "Add a lead",
    "Add to board",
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

// ---------- Pages ----------
function draw() {
  const find = ui.page === "find",
    n = (stage) => [...leads.values()].filter((l) => l.stage === stage).length;
  $("pBoard").hidden = !me || find;
  $("pFind").hidden = !me || !find;
  $("tBoard").toggleAttribute("aria-current", !find);
  $("tFind").toggleAttribute("aria-current", find);
  $("sum").textContent = ready
    ? `${leads.size - n("lost") - n("won")} open, ${n("meeting")} at meeting, ${n("won")} won`
    : "";
  if (me && !find) drawBoard();
}
const go = (page) => {
  ui.page = page;
  keep();
  draw();
  scrollTo(0, 0);
};
$("tBoard").onclick = () => go("board");
$("tFind").onclick = () => go("find");
$("who").onchange = (e) => {
  ui.who = e.target.value;
  keep();
  draw();
};

// ---------- Signing in ----------
async function enter(session) {
  const { data, error } = await db
    .from("team")
    .select("user_id,name")
    .order("name");
  if (error) return problem("The database did not answer. Reload the page.");
  me = data.find(({ user_id }) => user_id === session.user.id)?.name ?? null;
  if (!me) {
    problem(
      "You are signed in, but not on the team yet. Ask whoever set this up to add you.",
    );
    $("me").textContent = "Sign out";
    $("me").hidden = false;
    return;
  }
  team = data.map(({ name }) => name);
  $("signin").hidden = true;
  $("me").textContent = me;
  $("me").hidden = false;
  $("who").replaceChildren(
    el("option", { value: "", text: "Everybody’s leads" }),
    ...team.map((t) => el("option", { value: t, text: `${t}’s leads` })),
  );
  if (!team.includes(ui.who)) ui.who = "";
  $("who").value = ui.who;
  draw();
  await load();
}
$("signin").onsubmit = async (e) => {
  e.preventDefault();
  problem();
  const { data, error } = await db.auth.signInWithPassword({
    email: $("email").value.trim(),
    password: $("password").value,
  });
  $("password").value = "";
  if (error)
    return problem(
      error.status === 400
        ? "That email and password do not match."
        : "Signing in did not work. Try again.",
    );
  await enter(data.session);
};
const leave = async () => {
  await db.auth.signOut();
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
      const { error } = await db.auth.updateUser({
        password: $("newPassword").value,
      });
      if (error) throw Error("The password was not changed. Try a longer one.");
      return "Password changed";
    },
  );
  $("box")
    .querySelector(".body")
    .append(el("button", { type: "button", text: "Sign out", onclick: leave }));
};

async function start() {
  const { url, key, kinds, countries } = await (
    await fetch("/api/config")
  ).json();
  if (!url || !key)
    return problem(
      "The database is not connected yet. See the setup steps in README.md.",
    );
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
  db = window.supabase.createClient(url, key);
  const { data } = await db.auth.getSession();
  if (data.session) await enter(data.session);
  else $("signin").hidden = false;
  // What the others do shows up by itself.
  const again = () => {
    if (me && !document.hidden && !document.querySelector(".drag")) load();
  };
  setInterval(again, 20_000);
  document.addEventListener("visibilitychange", again);
}
start().catch((error) => {
  console.error(error);
  problem("The page could not start. Reload it.");
});
