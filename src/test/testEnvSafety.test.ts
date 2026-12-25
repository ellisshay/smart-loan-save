import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CASES, PEOPLE, refuseReason } from "../../scripts/test-env/seed.mjs";

type Person = { key: string; email: string; roles: string[] };
type SeedCase = { owner: string; case_type: string; advisor: string | null; intake: Record<string, unknown>; paid?: boolean };
const people = PEOPLE as Person[];
const cases = CASES as SeedCase[];

describe("test environment safety", () => {
  it("the seed refuses the live project and anything that is not a project URL", () => {
    expect(refuseReason("https://galdnzngimxthzzjqkjc.supabase.co", "k")).toMatch(/LIVE/);
    expect(refuseReason("https://c--4b849b81-37df-4d9a-a81a-3227ac0be891-prod.lovable.cloud", "k")).toMatch(/LIVE/);
    expect(refuseReason("", "k")).toMatch(/must be set/);
    expect(refuseReason("https://example.com", "k")).toMatch(/must look like/);
    expect(refuseReason("https://abcdefghijklmnopqrst.supabase.co", "k")).toBeNull();
  });

  it("fake people only, on a domain that can never receive mail", () => {
    for (const p of people) expect(p.email).toMatch(/@example\.test$/);
    expect(people.filter((p) => p.roles.includes("admin"))).toHaveLength(1);
    expect(people.filter((p) => p.roles.includes("mortgage_advisor"))).toHaveLength(2);
  });

  it("covers contract, no contract, refinance, and a case no advisor may see", () => {
    expect(cases.find((c) => c.intake.contract_stage === "signed" && c.case_type === "new" && c.advisor)).toBeTruthy();
    expect(cases.find((c) => c.intake.contract_stage === "pre_approval")).toBeTruthy();
    expect(cases.find((c) => c.case_type === "refi")).toBeTruthy();
    expect(cases.find((c) => c.advisor === null && c.paid)).toBeTruthy();
    expect(new Set(cases.map((c) => c.advisor).filter(Boolean)).size).toBe(2);
  });

  it("scripts refuse the live project, and no file holds a service role key", () => {
    for (const f of ["scripts/test-env/apply-migrations.ps1", "scripts/test-env/deploy-functions.ps1"]) expect(readFileSync(f, "utf8")).toContain("galdnzngimxthzzjqkjc");
    for (const f of ["scripts/test-env/seed.mjs", "scripts/test-env/apply-migrations.ps1", ".env.testenv.example", "docs/TEST_ENVIRONMENT.md"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/eyJhbGciOi|sb_secret_/);
    }
  });

  it("after-migrations removes the scheduled jobs that call the live project", () => {
    const sql = readFileSync("scripts/test-env/after-migrations.sql", "utf8");
    expect(sql).toMatch(/cron\.unschedule/);
    expect(sql).toMatch(/RAISE EXCEPTION 'a scheduled job still points at the live project'/);
  });

  it("local credentials files stay out of git", () => {
    expect(readFileSync(".gitignore", "utf8")).toMatch(/^\*\.local$/m);
  });
});
