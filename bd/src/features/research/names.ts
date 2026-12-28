const LEGAL = new Set(
  "inc incorporated corp corporation co company llc ltd limited lp llp plc holdings group the".split(
    " ",
  ),
);

/** Lower case, without punctuation. */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f'’.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** The words that tell a company apart. "A.B.C. Freight Inc. (Main)" gives "abc freight". */
export function coreName(name: string): string {
  const written = name.replace(/\(.*?\)/g, " ").split(/\bo\/a\b|\s[-–/]\s/i)[0];
  const words = plain(written).split(" ");
  return words.filter((word) => !LEGAL.has(word)).join(" ") || words.join(" ");
}

/** Whether a page mentions the company, by its name or the part that tells it apart. */
export function namesCompany(text: string, company: string): boolean {
  // "A D I Global" is written ADI.
  const name = coreName(company).replace(/\b(\w) (?=\w\b)/g, "$1");
  const page = plain(text);
  const [first, second] = name.split(" ");
  // Without spaces, "Tech Mark" and "TechMark" are the same.
  const squeezed = page.replaceAll(" ", "");
  if (second && squeezed.includes(first + second)) return true;
  return (
    first.length >= 3 &&
    (!second || !COMMON.test(first)) &&
    new RegExp(`\\b${first}`).test(page)
  );
}

/** First words that say nothing on their own. */
const COMMON =
  /^(all|action|advanced?|air|american?|auto\w*|best|business|canad\w*|central|city|custom|direct|eastern|express|first|general|global|international|national|new|north\w*|ontario|pacific|premi\w+|pro|quality|royal|south\w*|super\w*|toronto|total|united|universal|western|world)$/;
