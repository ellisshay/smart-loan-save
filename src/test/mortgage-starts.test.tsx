import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import HomeFloatingActions from "@/components/home/HomeFloatingActions";
import { FREE_VS_PAID, MORTGAGE_STARTS } from "@/lib/mortgageStarts";

// Audit package 1: a button that leads to a free check must not be called "opening a case".
describe("two clear starts: new mortgage or refinance", () => {
  beforeAll(() => {
    (globalThis as any).IntersectionObserver ??= class { observe() {} disconnect() {} };
  });

  it("each start names a free check and goes to its own existing check", () => {
    expect(MORTGAGE_STARTS.new).toMatchObject({ label: "בדיקה חינם למשכנתא חדשה", href: "/mortgage-check" });
    expect(MORTGAGE_STARTS.refi).toMatchObject({ label: "בדיקה חינם למחזור משכנתא", href: "/balance-check" });
  });

  it("says what is free and what is paid, with the fixed price", () => {
    expect(FREE_VS_PAID).toContain("חינם");
    expect(FREE_VS_PAID).toContain("שירות בתשלום, 3,450 ₪");
  });

  it("no homepage button labelled 'פתיחת תיק' leads to the free check", () => {
    for (const file of ["src/pages/HomePage.tsx", "src/components/home/HomeFloatingActions.tsx"]) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toMatch(/>\s*פתיחת תיק\s*</);
      expect(src).toContain("MORTGAGE_STARTS.new");
      expect(src).toContain("MORTGAGE_STARTS.refi");
    }
    expect(readFileSync("src/pages/HomePage.tsx", "utf8")).toContain("{FREE_VS_PAID}");
  });

  it("the floating homepage actions offer both starts", () => {
    render(<MemoryRouter><HomeFloatingActions blocked={false} /></MemoryRouter>);
    const hrefs = screen.getAllByRole("link", { hidden: true }).map((l) => l.getAttribute("href"));
    expect(hrefs).toEqual(["/mortgage-check", "/balance-check"]);
  });
});
