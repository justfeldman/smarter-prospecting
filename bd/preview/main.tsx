import { addProtocol } from "maplibre-gl";
import { Component, type ReactNode, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import bold from "bold.pbf";
import regular from "regular.pbf";
import CompaniesPage from "@/app/companies/page";
import CompanyPage from "@/app/companies/[id]/page";
import ContactsPage from "@/app/contacts/page";
import DashboardPage from "@/app/dashboard/page";
import EmailPage from "@/app/email/page";
import ListPage from "@/app/lists/[id]/page";
import MapPage from "@/app/map/page";
import NewsPage from "@/app/news/page";
import CheckInPage from "@/app/check-in/page";
import GoPage from "@/app/go/page";
import NearPage from "@/app/near/page";
import LinkedInPage from "@/app/linkedin/page";
import InstagramPage from "@/app/instagram/page";
import NotFoundPage from "@/app/not-found";
import OutboundPage from "@/app/outbound/page";
import CampaignPage from "@/app/email/campaign/page";
import PipelinePage from "@/app/pipeline/page";
import PerformancePage from "@/app/performance/page";
import SettingsPage from "@/app/settings/page";
import FindPage from "@/app/page";
import AiPage from "@/app/ai/page";
import { MainNav } from "@/components/main-nav";
import type { Listing } from "@/data/directory";
import {
  COUNTRIES,
  type Country,
  isCountry,
  regionName,
} from "@/lib/countries";
import { AI_PICKS } from "@/features/outreach/campaign";
import { callListCsv } from "@/features/companies/csv";
import { demo, directory } from "./demo-data";
import { Terminal } from "./demo";
import { Bell } from "@/features/notices/bell";
import { onRender, type PageFunction, path, readHash, search } from "./router";
import { load, save, type SaveState } from "./saved";
import { local as store } from "./store";

const loading = document.getElementById("loading")!;
const root = createRoot(document.getElementById("app")!);

addProtocol("local", async ({ url }) => ({
  // Only the first block of letters is on board. It has every character of the city names.
  data: url.endsWith("/0-255")
    ? (url.includes("Bold") ? bold : regular).slice().buffer
    : new ArrayBuffer(0),
}));

async function read(file: string, onBytes: (bytes: number) => void) {
  const response = await fetch(file);
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  const chunks: BlobPart[] = [];
  for (const reader = response.body!.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    onBytes(value.length);
  }
  return JSON.parse(await new Blob(chunks).text());
}

type Snapshot = {
  /** Country, moment and how many businesses, in the order of the file. */
  readings: [Country, string, number][];
  picks: string[];
  checks: [string, string, string | null, string | null, string | null][];
  research: [string, string, string | null, string | null, string | null][];
  contacts: (string | number | null)[][];
  rounds: (string | number | null)[][];
};

async function start() {
  let bytes = 0;
  const progress = (more: number) => {
    bytes += more;
    loading.textContent = `Loading the businesses. ${(bytes / 1e6).toFixed(1)} MB read.`;
  };
  const [rows, snapshot] = (await Promise.all([
    read("companies.json", progress),
    read("snapshot.json", progress),
  ])) as [unknown[][], Snapshot];
  const [columns, ...values] = rows as [string[], ...unknown[][]];
  const listings = values.map(
    (row) => Object.fromEntries(columns.map((c, i) => [c, row[i]])) as Listing,
  );
  let from = 0;
  for (const [, at, count] of snapshot.readings)
    store().replaceDirectory(
      listings.slice(from, (from += count)),
      new Date(at),
    );
  // The snapshot's rows are the app's own, so they go straight into its tables.
  const { db } = store() as unknown as {
    db: import("node:sqlite").DatabaseSync;
  };
  const insert = (sql: string, all: (string | number | null)[][]) => {
    const statement = db.prepare(sql);
    db.exec("BEGIN");
    for (const row of all) statement.run(...row);
    db.exec("COMMIT");
  };
  insert("INSERT INTO checks VALUES (?, ?, ?, ?, ?)", snapshot.checks);
  insert("INSERT INTO research VALUES (?, ?, ?, ?, ?)", snapshot.research);
  insert(
    "INSERT INTO contacts (company_id, name, title, email, source_url, is_edited) VALUES (?, ?, ?, ?, ?, 0)",
    snapshot.contacts,
  );
  insert(
    "INSERT INTO growth_rounds VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    snapshot.rounds,
  );
  await load(showSaveState);
  // After the user's own lists, whose numbers must not change.
  if (snapshot.picks.length)
    store().addToList(store().createList(AI_PICKS), snapshot.picks);

  answerRequests();
  onRender(draw, () => {
    if (!demo.isOn) save();
  });
  addEventListener("hashchange", () => {
    readHash();
    draw();
    document.querySelector("main")?.scrollTo(0, 0);
  });
  readHash();
  await draw();
  loading.remove();
  createRoot(document.getElementById("demo")!).render(<Terminal />);
}

/** The two addresses the app's own components ask for. */
function answerRequests() {
  const { fetch } = window;
  window.fetch = async (input, init) => {
    const url = String(input);
    const country = /^\/api\/companies\?country=(\w+)$/.exec(url)?.[1];
    if (isCountry(country))
      return new Response(
        (directory[country] ??= JSON.stringify({
          companies: store().companies(country),
          readAt: store().readAt(country),
        })),
      );
    const id = /^\/api\/companies\/(\w+)$/.exec(url)?.[1];
    if (id) return Response.json(store().record(id));
    return fetch(input, init);
  };
  // A call list is a download, which the page has to ask for.
  document.addEventListener("click", async (event) => {
    const link = (event.target as Element).closest?.('a[href$="/csv"]');
    if (!link) return;
    event.preventDefault();
    const [, kind, id] = link.getAttribute("href")!.split("/");
    const { name, companies } = kind === "regions" ? regionOf(id) : listOf(id);
    const downloads = await window.claude?.use("downloads");
    await downloads
      ?.save({
        filename: `${name}.csv`,
        data: callListCsv(companies, store().summaries(), store().fits()),
      })
      .catch(() => {});
  });
}

const listOf = (id: string) => {
  const { list, companies } = store().list(id)!;
  return { name: list.name, companies };
};
const regionOf = (id: string) => {
  const [country, region] = id.split("-") as [Country, string];
  return {
    name: `${regionName(country, region)}, ${COUNTRIES[country].label}`,
    companies: store()
      .companies(country)
      .filter(({ province }) => province === region),
  };
};

const PAGES: [RegExp, PageFunction][] = [
  [/^\/$/, FindPage as PageFunction],
  [/^\/map$/, MapPage as PageFunction],
  [/^\/pipeline$/, PipelinePage as unknown as PageFunction],
  [/^\/performance$/, PerformancePage as unknown as PageFunction],
  [/^\/settings$/, (async () => SettingsPage()) as PageFunction],
  [/^\/dashboard$/, DashboardPage as PageFunction],
  [/^\/companies$/, CompaniesPage as PageFunction],
  [/^\/companies\/(?<id>\w+)$/, CompanyPage as unknown as PageFunction],
  [/^\/contacts$/, ContactsPage as unknown as PageFunction],
  [/^\/email$/, EmailPage as PageFunction],
  [/^\/outbound$/, OutboundPage as PageFunction],
  [/^\/lists\/(?<id>\d+)$/, ListPage as unknown as PageFunction],
  [/^\/email\/campaign$/, CampaignPage as PageFunction],
  [/^\/ai$/, AiPage as PageFunction],
  [/^\/check-in$/, CheckInPage as unknown as PageFunction],
  [/^\/go$/, GoPage as unknown as PageFunction],
  [/^\/near$/, NearPage as PageFunction],
  [/^\/linkedin$/, LinkedInPage as PageFunction],
  [/^\/instagram$/, InstagramPage as unknown as PageFunction],
  [/^\/news$/, NewsPage as PageFunction],
];

async function draw() {
  const now = path();
  let page: ReactNode = <NotFoundPage />;
  for (const [pattern, Page] of PAGES) {
    const match = pattern.exec(now);
    if (!match) continue;
    try {
      page = await Page({
        params: Promise.resolve({ ...match.groups }),
        searchParams: Promise.resolve(search()),
      });
    } catch (error) {
      console.error(error);
    }
    break;
  }
  if (now !== path()) return;
  // A phone has no room for it beside the work.
  document.getElementById("demo")!.hidden =
    now !== "/" && !demo.isOn && matchMedia("(max-width: 1023px)").matches;
  root.render(
    <StrictMode>
      <Boundary>
        <div className="flex h-full flex-col-reverse lg:flex-row">
          <MainNav key={now} />
          <main
            key={now.split("/")[1] + (now.split("/")[2] ?? "")}
            className="min-h-0 min-w-0 flex-1 overflow-y-auto"
          >
            {page}
          </main>
          <Bell />
        </div>
      </Boundary>
    </StrictMode>,
  );
}

class Boundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    return this.state.failed ? (
      <p className="p-6">This page failed to draw. Reload it to try again.</p>
    ) : (
      this.props.children
    );
  }
}

const TEXT: Record<SaveState, string> = {
  saved: "",
  saving: "",
  browser: "Your changes are kept in this browser only.",
  failed: "Your last change was not saved. Reload to see what was kept.",
};
function showSaveState(state: SaveState) {
  const note = document.getElementById("save-state")!;
  note.textContent = TEXT[state];
  note.hidden = !TEXT[state];
}

start().catch((error) => {
  console.error(error);
  loading.textContent =
    "The businesses could not be loaded. Reload to try again.";
});
