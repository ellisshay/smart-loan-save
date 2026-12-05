import { describe, expect, it } from "vitest";
import { organizationSchema, websiteSchema, SITE_NAME } from "./config";

describe("brand schema", () => {
  it("names the brand and lists the one-word and domain spellings", () => {
    for (const s of [organizationSchema, websiteSchema]) {
      expect(s.name).toBe(SITE_NAME);
      expect(s.alternateName).toEqual(["EasyMorte", "easymorte.co.il"]);
      expect(s.alternateName).not.toContain(s.name);
    }
  });
});
