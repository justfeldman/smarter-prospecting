/**
 * Where the board keeps its leads: Supabase, as the person signed in. The board only knows these functions, so it can
 * also run on something else.
 */
let db;

export const hasAccounts = true;
/** Whether the reader can go to any website, or only offers a list made before. */
export const readsTheWeb = true;
export const samples = {};

/** What the board needs to draw itself. */
export async function connect() {
  const { url, key, kinds, countries } = await (
    await fetch("/api/config")
  ).json();
  if (!url || !key)
    throw Error(
      "The database is not connected yet. See the setup steps in README.md.",
    );
  db = window.supabase.createClient(url, key);
  return { kinds, countries };
}

/** Who is signed in, or null. `me` is null for somebody who is not on the team. */
export async function whoIsIt() {
  const { data } = await db.auth.getSession();
  if (!data.session) return null;
  const { data: team, error } = await db
    .from("team")
    .select("user_id,name")
    .order("name");
  if (error) throw Error("The database did not answer. Reload the page.");
  return {
    me:
      team.find(({ user_id }) => user_id === data.session.user.id)?.name ??
      null,
    team: team.map(({ name }) => name),
  };
}
export async function signIn(email, password) {
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error)
    throw Error(
      error.status === 400
        ? "That email and password do not match."
        : "Signing in did not work. Try again.",
    );
}
export const signOut = () => db.auth.signOut();
export async function changePassword(password) {
  const { error } = await db.auth.updateUser({ password });
  if (error) throw Error("The password was not changed. Try a longer one.");
}

export async function load() {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("leads")
      .select("*")
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
/** What every email is written from. */
export async function playbook() {
  const { data, error } = await db.from("playbook").select("*");
  if (error) throw error;
  return data[0]?.words;
}
export async function savePlaybook(words) {
  const { data, error } = await db
    .from("playbook")
    .update({ words })
    .eq("id", 1)
    .select();
  if (error || !data[0]) throw error ?? Error("Not found");
}
/** Claude needs a key on the server, which is not there yet: emails start from the standard one. */
export const askClaude = null;

/** Calls `again` whenever the leads may have changed. */
export function watch(again) {
  setInterval(() => document.hidden || again(), 20_000);
  document.addEventListener(
    "visibilitychange",
    () => document.hidden || again(),
  );
}
/** Changes one lead and gives it back as saved. */
export async function change(id, values) {
  const { data, error } = await db
    .from("leads")
    .update(values)
    .eq("id", id)
    .select();
  if (error || !data[0]) throw error ?? Error("Not found");
  return data[0];
}
/** Adds leads and gives back the new ones. The database refuses a website it already has. */
export async function add(rows) {
  const { data, error } = await db
    .from("leads")
    .upsert(rows, { onConflict: "site", ignoreDuplicates: true })
    .select();
  if (error) {
    console.error(error);
    throw Error("The database did not take it.");
  }
  return data;
}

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
      stop: [401, 403, 503].includes(answer.status),
    });
  return said;
}
export const find = (kind, town, country) =>
  ask("/api/find", { kind, town, country });
export const read = (kind, business) => ask("/api/read", { kind, business });
