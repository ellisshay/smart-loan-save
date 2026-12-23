import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { summarizeRetention, type RetentionRow } from "./retention";

const row = (rule: string, object_type: string, held = false): RetentionRow =>
  ({ rule, object_type, object_id: "x", case_id: null, file_path: null, due_since: "2020-01-01", held });

describe("retention report", () => {
  it("counts cases, documents and entries per rule, held items apart", () => {
    const s = summarizeRetention([row("closed_case", "case"), row("closed_case", "document"), row("closed_case", "case", true), row("audit_log", "audit_entry")]);
    expect(s.closed_case).toEqual({ cases: 1, documents: 1, entries: 0, held: 1 });
    expect(s.audit_log.entries).toBe(1);
  });

  it("the report function never deletes or schedules", () => {
    const sql = readFileSync("drizzle/migrations/0018_retention_report.sql", "utf8").replace(/--.*$/gm, "");
    expect(sql).not.toMatch(/\b(DELETE|TRUNCATE|DROP TABLE|cron\.schedule|storage\.objects)\b/i);
    expect(sql).toMatch(/STABLE/);
    expect(sql).toMatch(/IF NOT public\.is_admin\(\)/);
  });
});
