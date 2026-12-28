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

/** Runs the company, or the part of it we sell to. */
export const canDecide = (title: string | null) => seniority(title) <= 2;
