import { guardSupabaseUrl } from "./liveGuard";

/**
 * The Supabase address for direct fetch calls (functions, RPC). Goes through the same guard
 * as the client, so a local server or the test build never reaches the live project.
 * Use this instead of import.meta.env.VITE_SUPABASE_URL anywhere outside client.ts.
 */
export const SUPABASE_BASE_URL = guardSupabaseUrl(import.meta.env.VITE_SUPABASE_URL, {
  mode: import.meta.env.MODE,
  hostname: typeof window !== "undefined" ? window.location.hostname : null,
});
