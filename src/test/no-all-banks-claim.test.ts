import { describe, expect, it } from "vitest";
import { execSync } from "node:child_process";

// #13: "offers from all the leading banks" has no basis yet, so it is not on the site.
describe("unbacked bank claim", () => {
  it("does not appear anywhere in src", () => {
    const hits = execSync('grep -rln "מכל הבנקים" src --include=*.ts --include=*.tsx || true', { encoding: "utf8" })
      .split("\n").filter((f) => f && !f.endsWith(".test.ts"));
    expect(hits).toEqual([]);
  });
});
