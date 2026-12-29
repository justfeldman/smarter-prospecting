/** Runs once when the app starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Finish reading that was waiting when the app was last closed.
  const { startChecks, startResearch } =
    await import("@/features/research/runner");
  void startResearch();
  void startChecks();
  const { startEngine } = await import("@/features/learning/engine");
  startEngine();
}
