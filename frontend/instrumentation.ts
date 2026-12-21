// Runs once when the server starts (Next.js instrumentation).
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startComplianceWorker } = await import("@backend/compliance-agent/worker");
    startComplianceWorker();
  }
}
