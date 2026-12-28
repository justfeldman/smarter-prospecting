/** 1 runs the company, 2 runs a part of it that AI could help, 3 is anyone else. */
export function seniority(title: string | null): 1 | 2 | 3 {
  if (!title) return 3;
  if (
    /\b(owner|founder|proprietor|ceo|chief executive|general manager|managing (partner|director)|principal)\b/i.test(
      title,
    ) ||
    /(?<!vice[- ])\bpresident\b/i.test(title)
  )
    return 1;
  if (
    /\b(coo|cfo|cto|cio|chief|vice[- ]president|v\.?p\.?|evp|svp|controller|comptroller)\b|\b(operations?|finance|it|information technology|technology|administration|office|logistics|customer service)\b.*\b(manager|director|head)\b|\b(manager|director|head)\b.*\b(operations?|finance|it|technology|administration)\b/i.test(
      title,
    )
  )
    return 2;
  return 3;
}
