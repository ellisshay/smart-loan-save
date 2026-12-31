import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

function sourceFiles(dir: string): string[] {
  return readdirSync(join(root, dir)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    if (statSync(join(root, rel)).isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [rel] : [];
  });
}
const SITE = [...sourceFiles("src"), "supabase/functions/public-chat/index.ts"];

describe("public claims", () => {
  it("TrustBar, with its regulator and licensed-advisor claims, is gone", () => {
    expect(existsSync(join(root, "src/components/home/TrustBar.tsx"))).toBe(false);
    for (const f of SITE) {
      const text = read(f);
      expect(text, f).not.toMatch(/מוסדר ע.{0,3}י רשות שוק ההון/);
      expect(text, f).not.toMatch(/יועצים מורשים/);
    }
  });

  it("no page says a meeting is never needed", () => {
    for (const f of SITE) {
      const text = read(f);
      expect(text, f).not.toMatch(/ללא פגישות|בלי פגישות מיותרות|בלי פגישות ובלי|בלי לצאת מהבית/);
      expect(text, f).not.toMatch(/צריך להגיע לפגישה\?", a: "לא\./);
    }
  });

  it("the meeting answer says the bank is visited only at the end", () => {
    const line = "מגיעים לבנק רק בסוף, לפגישה ולחתימה";
    for (const f of ["src/pages/HomePage.tsx", "src/seo/landingContent.ts", "src/pages/HowItWorksPage.tsx"]) expect(read(f), f).toContain(line);
  });

  it("how-it-works makes no absolute security claim", () => {
    const page = read("src/pages/HowItWorksPage.tsx");
    expect(page).not.toContain("מאובטח לחלוטין");
    expect(page).toContain("המידע מוצפן בשמירה ובהעברה, והגישה אליו מוגבלת ונרשמת");
  });

  it("the disclosure is wired into the footer, the pricing page and before payment", () => {
    for (const f of ["src/components/Layout.tsx", "src/pages/PricingPage.tsx", "src/pages/dashboard/DashboardPayment.tsx"]) expect(read(f), f).toContain("<ServiceDisclosure");
    const pay = read("src/pages/dashboard/DashboardPayment.tsx");
    expect(pay.indexOf("<ServiceDisclosure")).toBeLessThan(pay.indexOf("לתשלום ₪3,450"));
  });
});
