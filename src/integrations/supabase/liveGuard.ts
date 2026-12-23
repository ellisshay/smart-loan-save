/**
 * Keeps local servers and the test environment away from the live database.
 *
 * The live project is identified by its public identifiers (not secrets). When the app runs
 * on a local host, or in the "testenv" build mode, and the configured URL is the live one,
 * the client is pointed at an address that refuses every request instead.
 */
export const LIVE_PROJECT_MARKERS = ["galdnzngimxthzzjqkjc", "4b849b81-37df-4d9a-a81a-3227ac0be891"] as const;
export const BLOCKED_SUPABASE_URL = "http://127.0.0.1:9/live-database-blocked";

export function isLiveSupabaseUrl(url: string | undefined | null): boolean {
  const u = String(url ?? "").toLowerCase();
  return LIVE_PROJECT_MARKERS.some((m) => u.includes(m));
}

export function isLocalHost(hostname: string | undefined | null): boolean {
  const h = String(hostname ?? "").toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1" || h.endsWith(".localhost") || h.endsWith(".test");
}

export function guardSupabaseUrl(url: string | undefined, ctx: { mode?: string; hostname?: string | null } = {}): string {
  const testMode = ctx.mode === "testenv";
  const local = isLocalHost(ctx.hostname);
  if ((testMode || local) && (isLiveSupabaseUrl(url) || (testMode && !url))) {
    console.error("[EASY MORTE] The live database is blocked here. Set the test project in .env.testenv.local (see docs/TEST_ENVIRONMENT.md).");
    return BLOCKED_SUPABASE_URL;
  }
  return url as string;
}
