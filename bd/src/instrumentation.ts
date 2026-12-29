/** Runs once when the app starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Finish reading that was waiting when the app was last closed.
  const { startChecks, startResearch } =
    await import("@/features/research/runner");
  const { localStore } = await import("@/data/store");
  const { adoptOldFiles } = await import("@/features/connections/vault");
  // Before the first page asks which mailbox is connected.
  await localStore()
    .then(({ userId }) => adoptOldFiles(userId))
    .catch(console.error);
  const { platform, welcomeOwner } = await import("@platform/setup.ts");
  await platform().then(welcomeOwner).catch(console.error);
  void startResearch();
  void startChecks();
  const { startEngine } = await import("@/features/learning/engine");
  startEngine();
}
