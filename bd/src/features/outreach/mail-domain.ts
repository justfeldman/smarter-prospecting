/** Whether an address can receive email at all. Nothing is sent to find out. */
import { promises as dns } from "node:dns";

export type MailCheck = "yes" | "no" | "unknown";
type Resolver = Pick<typeof dns, "resolveMx" | "lookup">;

/** Looks up the mail server of the address's domain. "unknown" when the internet does not answer. */
export async function acceptsMail(
  email: string,
  resolver: Resolver = dns,
): Promise<MailCheck> {
  const domain = email.split("@")[1];
  if (!domain) return "no";
  try {
    const servers = await resolver.resolveMx(domain);
    // One empty name is how a domain says that it takes no email (RFC 7505).
    return servers.some(({ exchange }) => exchange && exchange !== ".")
      ? "yes"
      : "no";
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === "ENOTFOUND") return "no";
    if (code !== "ENODATA") return "unknown";
  }
  // Without a mail server of its own, mail goes to the domain itself, so that has to exist.
  return resolver.lookup(domain).then(
    () => "unknown",
    (error: NodeJS.ErrnoException) =>
      error.code === "ENOTFOUND" ? "no" : "unknown",
  );
}
