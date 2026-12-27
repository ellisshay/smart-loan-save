import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BLOCKED_SUPABASE_URL, guardSupabaseUrl, isLiveSupabaseUrl } from "./liveGuard";

const LIVE = "https://c--4b849b81-37df-4d9a-a81a-3227ac0be891-prod.lovable.cloud";
const LIVE_DIRECT = "https://galdnzngimxthzzjqkjc.supabase.co";
const TEST = "https://abcdefghijklmnopqrst.supabase.co";

describe("live database guard", () => {
  it("recognises both live addresses", () => {
    expect(isLiveSupabaseUrl(LIVE)).toBe(true);
    expect(isLiveSupabaseUrl(LIVE_DIRECT)).toBe(true);
    expect(isLiveSupabaseUrl(TEST)).toBe(false);
  });

  it("blocks the live database on a local server", () => {
    for (const hostname of ["localhost", "127.0.0.1", "app.localhost", "easymorte.test"]) {
      expect(guardSupabaseUrl(LIVE, { mode: "development", hostname })).toBe(BLOCKED_SUPABASE_URL);
      expect(guardSupabaseUrl(LIVE_DIRECT, { mode: "development", hostname })).toBe(BLOCKED_SUPABASE_URL);
    }
  });

  it("blocks the live database, or a missing address, in the test build wherever it runs", () => {
    expect(guardSupabaseUrl(LIVE, { mode: "testenv", hostname: "test.example.org" })).toBe(BLOCKED_SUPABASE_URL);
    expect(guardSupabaseUrl(undefined, { mode: "testenv", hostname: "test.example.org" })).toBe(BLOCKED_SUPABASE_URL);
  });

  it("lets the test project through locally, and leaves the live site alone", () => {
    expect(guardSupabaseUrl(TEST, { mode: "testenv", hostname: "localhost" })).toBe(TEST);
    expect(guardSupabaseUrl(TEST, { mode: "development", hostname: "localhost" })).toBe(TEST);
    expect(guardSupabaseUrl(LIVE, { mode: "production", hostname: "easymorte.co.il" })).toBe(LIVE);
    expect(guardSupabaseUrl(LIVE, { mode: "development", hostname: "id-preview--x.lovable.app" })).toBe(LIVE);
  });

  it("no code reads the raw Supabase address except the client and the guarded base URL", () => {
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
    const files = walk("src").filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f));
    const raw = files.filter((f) => readFileSync(f, "utf8").includes("import.meta.env.VITE_SUPABASE_URL"));
    expect(raw.sort()).toEqual(["src/integrations/supabase/baseUrl.ts", "src/integrations/supabase/client.ts"]);
  });

  it("the client goes through the guard (catches a regenerated client.ts)", () => {
    const client = readFileSync("src/integrations/supabase/client.ts", "utf8");
    expect(client).toMatch(/const SUPABASE_URL = guardSupabaseUrl\(import\.meta\.env\.VITE_SUPABASE_URL/);
  });
});
