export const HIGH_FIT_SCORE = 75;
const MEDIUM_FIT_SCORE = 55;

export function fitLabel(score: number) {
  if (score >= HIGH_FIT_SCORE) return "High";
  if (score >= MEDIUM_FIT_SCORE) return "Medium";
  return "Low";
}
