/** Sends through the Gmail connection of whoever is looking at the page. It holds no password. */
import { demo, PERSON } from "../demo-data";
import type { Draft } from "@/features/outreach/templates";

export class MailError extends Error {}

const SERVER = "Gmail";
type Mcp = {
  callTool(server: string, tool: string, input: object): Promise<unknown>;
};
const gmail = () =>
  (window.claude?.use("mcp") ?? Promise.resolve(null)) as Promise<Mcp | null>;

/** Asked once; a page outside claude.ai has no answer to wait for. */
let found: Promise<string | null> | undefined;
export const connectedAddress = () =>
  (found ??= Promise.race([
    gmail().then((mcp) => (mcp ? "your Gmail on claude.ai" : null)),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000)),
  ]).catch(() => null));

export const connect = async (): Promise<void> => {};
export const disconnect = async (): Promise<void> => {};

/** By error code, since each has its own remedy. */
const HELP: Record<string, string> = {
  needs_reauth:
    "Your Gmail connection has expired. Reconnect it in claude.ai Settings, Connectors.",
  server_not_connected:
    "Gmail is not connected. Add it in claude.ai Settings, Connectors.",
  selection_required:
    "You have more than one Gmail connection. Choose one when claude.ai asks, then send again.",
  approval_required: "Not sent. Gmail needs your approval for this email.",
  cancelled: "Not sent. Gmail needs your approval for this email.",
  not_in_manifest: "Not sent. This page is not allowed to use your Gmail.",
  blocked_by_policy:
    "Sending is not available to this page. Use “Open in Gmail” instead.",
  rate_limited: "Not sent. Gmail is busy. Wait a minute and try again.",
  tool_error: "Gmail refused the email.",
};

export async function sendMail(
  _userId: string,
  to: string,
  { subject, body }: Draft,
): Promise<void> {
  if (demo.isOn) {
    if (to !== PERSON.email)
      throw new MailError("Not sent. Press Clear demo first.");
    return;
  }
  const mcp = await gmail();
  if (!mcp) throw new MailError("Gmail is not available on this page.");
  try {
    await mcp.callTool(SERVER, "send_message", { to: [to], subject, body });
  } catch (error) {
    const { code = "" } = error as { code?: string };
    console.error(code);
    throw new MailError(
      HELP[code] ??
        // It may have gone out all the same, so nobody should press Send twice.
        "Gmail did not confirm it. Look in your Sent folder before you try again.",
    );
  }
}
