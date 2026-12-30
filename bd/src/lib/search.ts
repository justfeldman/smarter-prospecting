/** Without accents, capitals and the marks people leave out. */
export const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f.'’]/g, "")
    .toLowerCase()
    .trim();

/** Every word somebody typed is in the text, in any order. Accents and capitals do not matter. */
export function fits(text: string, typed: string): boolean {
  const inside = plain(text);
  return plain(typed)
    .split(/[\s,]+/)
    .every((word) => inside.includes(word));
}
