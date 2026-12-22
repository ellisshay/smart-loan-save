import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// The public chat and its widget must state the current offer, not the old one.
const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const FILES = ["supabase/functions/public-chat/index.ts", "src/components/PublicChatWidget.tsx", "src/components/home/TrustBar.tsx"];

describe("public price and service claims", () => {
  it.each(FILES)("%s has no old price, 48 hours or licensed-advisors claim", (file) => {
    const text = read(file);
    expect(text).not.toMatch(/197/);
    expect(text).not.toMatch(/48\s*שעות/);
    expect(text).not.toMatch(/יועצים מורשים/);
  });

  it("chat prompt and widget state 3,450 ₪ including VAT and up to 72 hours from a complete paid case", () => {
    const prompt = read("supabase/functions/public-chat/index.ts");
    expect(prompt).toContain('3,450 ₪ כולל מע"מ');
    expect(prompt).toMatch(/עד 72 שעות.*התיק מלא.*התשלום אושר/);
    const widget = read("src/components/PublicChatWidget.tsx");
    expect(widget).toContain("3,450 ₪ כולל מע״מ");
    expect(widget).toContain("עד 72 שעות מתיק מלא ששולם");
  });
});
