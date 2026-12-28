/** Runs once when the app starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Finish research that was waiting when the app was last closed.
  const { startResearch } = await import("@/features/research/runner");
  startResearch();
}
