/** 1 runs the company, 2 owns its marketing, growth or creative, 3 is anyone else. */
export function seniority(title: string | null): 1 | 2 | 3 {
  if (!title) return 3;
  if (
    /\b(owner|founder|proprietor|ceo|chief executive|general manager|managing (partner|director)|principal)\b/i.test(
      title,
    ) ||
    /(?<!vice[- ])\bpresident\b/i.test(title)
  )
    return 1;
  const part =
    "(marketing|growth|creative|brand|e-?commerce|digital|paid|social media|media|content|acquisition|operations?)";
  const rank =
    "(manager|director|head|lead|strategist|vice[- ]president|v\\.?p\\.?|chief)";
  return new RegExp(
    `\\b(cmo|coo|chief)\\b|\\b${part}\\b.*\\b${rank}(?!\\w)|\\b${rank}(?!\\w).*\\b${part}\\b`,
    "i",
  ).test(title)
    ? 2
    : 3;
}

const SHORT =
  /^(ceo|coo|cfo|cmo|cto|cpo|cro|vp|svp|evp|gm|hr|it|pr|seo|rn|np|md|tcm|bc|ab|sk|mb|on|qc|ns|nb|nsw|vic|qld|wa|sa|tas|nt|act)$/i;
const SMALL = /^(and|or|of|the|for|at|in|to)$/i;

/** Some websites shout: FOUNDER & CEO reads Founder & CEO. A title in ordinary letters stays as it is. */
export function readable(title: string | null): string | null {
  if (!title || title !== title.toUpperCase()) return title;
  return title.replace(/\p{L}[\p{L}\p{M}'’]*/gu, (word, at: number) => {
    if (SHORT.test(word)) return word;
    const small = word.toLowerCase();
    return at && SMALL.test(word) ? small : word[0] + small.slice(1);
  });
}

/** Runs the company, or the part of it we sell to. */
export const canDecide = (title: string | null) => seniority(title) <= 2;
