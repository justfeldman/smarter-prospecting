/** Remembered by this browser only. Without storage everything stays new until the page closes. */
const KEY = "prospect-map-seen";
let seen = "";

export async function seenAt(): Promise<string> {
  try {
    return localStorage.getItem(KEY) ?? seen;
  } catch {
    return seen;
  }
}

export async function saveSeen(_saved: unknown, at: string): Promise<void> {
  seen = at;
  try {
    localStorage.setItem(KEY, at);
  } catch {}
}
