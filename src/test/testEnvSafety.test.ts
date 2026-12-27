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

  it("nothing can call the live project during the setup, even if it stops halfway", () => {
    const before = readFileSync("scripts/test-env/before-migrations.sql", "utf8");
    expect(before).toMatch(/extname IN \('pg_cron', 'pg_net'\)\) THEN\s+RAISE EXCEPTION 'Refusing/);
    expect(before).toMatch(/active boolean NOT NULL DEFAULT false CHECK \(active = false\)/);
    const apply = readFileSync("scripts/test-env/apply-migrations.ps1", "utf8");
    // the guard runs first, and every copy is checked before the first file runs
    expect(apply).toMatch(/\$files = @\(Get-Item -LiteralPath \(Join-Path \$PSScriptRoot "before-migrations.sql"\)\) \+ \$early \+ \$drizzle \+ \$late/);
    expect(apply.indexOf("still names the live project")).toBeLessThan(apply.indexOf("foreach ($c in $copies) {\n  Write-Host"));
    expect(apply).toContain("blocked-live-project.invalid");
    const after = readFileSync("scripts/test-env/after-migrations.sql", "utf8");
    expect(after).toMatch(/RAISE EXCEPTION 'a job still points at the live project'/);
    expect(after).toMatch(/RAISE EXCEPTION 'pg_cron or pg_net was enabled during the setup'/);
  });

  it("a migration that depends on drizzle runs after drizzle, and the result is checked", () => {
    const apply = readFileSync("scripts/test-env/apply-migrations.ps1", "utf8");
    expect(apply).toContain("'^--\\s*Depends on drizzle (\\d{4})'");
    const launch = readFileSync("supabase/migrations/20261224120000_launch_payments_reminders_sla.sql", "utf8");
    expect(launch).toMatch(/^-- Depends on drizzle 0015/m);
    const check = readFileSync("scripts/test-env/check-setup.sql", "utf8");
    expect(check).toMatch(/^BEGIN;/m);
    expect(check.trimEnd().endsWith("ROLLBACK;")).toBe(true);
    expect(check).toContain("contract in review: not ready (3 arguments)");
    expect(check).toContain("payslips in review: not ready (1 argument)");
    expect(check).toContain("all verified and complete but not paid: the 72 hours do not start");
    expect(check).not.toMatch(/@(?!example\.test)[a-z0-9-]+\.[a-z]/i);
  });

  it("local credentials files stay out of git", () => {
    expect(readFileSync(".gitignore", "utf8")).toMatch(/^\*\.local$/m);
  });
});
