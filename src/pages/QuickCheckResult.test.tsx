import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import QuickCheckPage, { ResultView } from "./QuickCheckPage";
import { QUICK_CHECK_SESSION_KEY } from "@/lib/quickCheckSession";
import { quizToIntake } from "@/hooks/useIntakeForm";
import { supabase } from "@/integrations/supabase/client";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
    functions: { invoke: vi.fn() },
    rpc: vi.fn(),
  },
}));
beforeAll(() => vi.stubGlobal("ResizeObserver", class {
  observe() {}
  unobserve() {}
  disconnect() {}
}));
afterAll(() => vi.unstubAllGlobals());
const rates = { prime: 6, fixed_not_linked: 5, fixed_linked: 3, variable_5: 5, cpi_annual: 2.5 };
const a = { goal: "first" as const, value: 2_000_000, equity: 600_000, firstName: "", phone: "", income: 30_000, obligations: 0, balance: 0, currentPayment: 0, yearsLeft: 0, borrowers: "2" };
const nis = (v: number) => `₪${Math.round(v).toLocaleString("he-IL")}`;

describe("new mortgage: target payment and purchase costs (#52, #57 item 3)", () => {
  const view = () => render(<MemoryRouter><ResultView a={a} loan={1_400_000} years={25} refi={false} rates={rates} token="t" /></MemoryRouter>);
  it("unknown purchase costs are not assumed; entering them raises the loan the mixes are built on", () => {
    view();
    expect(screen.getByText(nis(1_400_000))).toBeTruthy();
    expect(screen.getByText(/עלויות הרכישה עוד לא ידועות ולא נכללו/)).toBeTruthy();
    const before = screen.getAllByText(/החזר חודשי משוער/)[0].nextSibling?.textContent;
    fireEvent.change(screen.getByLabelText(/עלויות רכישה מתוך ההון העצמי/), { target: { value: "120,000" } });
    expect(screen.getByText(nis(1_520_000))).toBeTruthy();
    expect(screen.getByText(/כולל ₪120,000 עלויות רכישה/)).toBeTruthy();
    expect(screen.getAllByText(/החזר חודשי משוער/)[0].nextSibling?.textContent).not.toBe(before);
  });
  it("target payment is judged per mix, including the stress test", () => {
    view();
    fireEvent.change(screen.getByLabelText(/החזר חודשי שנוח לכם/), { target: { value: "9,000" } });
    const verdicts = screen.getAllByText(/בתוך היעד|מעל היעד/).map((e) => e.textContent);
    expect(verdicts).toHaveLength(3);
    // 1.4M/25y (values from the engine): stable 8,129 -> 8,915 under stress; flexible 8,602 -> 9,925.
    expect(verdicts[0]).toBe("בתוך היעד שלכם גם בתרחיש הלחץ");
    expect(verdicts[2]).toBe("בתוך היעד היום, אבל חורג ממנו בתרחיש הלחץ");
  });
  it("LTV above the cap for the deal type is stated, not hidden", () => {
    view();
    fireEvent.change(screen.getByLabelText(/עלויות רכישה מתוך ההון העצמי/), { target: { value: "150,000" } });
    expect(screen.getByText(/מעל התקרה לסוג העסקה \(75%\)/)).toBeTruthy();
  });
  it("the target payment reaches the intake as the same question, asked once", () => {
    localStorage.setItem("easymort_quick_check", JSON.stringify({ answers: { ...a, targetPayment: 8600, purchaseCosts: 120000 } }));
    expect(quizToIntake().liabilities).toEqual({ maxDesiredPayment: 8600 });
    localStorage.clear();
  });
});

describe("email results without continuing the application", () => {
  function Location() {
    return <div data-testid="location">{useLocation().pathname}</div>;
  }

  it("sends the existing inquiry results without registration, navigation or marketing consent", async () => {
    vi.mocked(supabase.auth.getUser).mockResolvedValueOnce({
      data: { user: { id: "u1", email: "test@example.com", email_confirmed_at: "2026-12-06T00:00:00Z" } as never },
      error: null,
    });
    vi.mocked(supabase.functions.invoke).mockResolvedValue({ data: { ok: true }, error: null });
    vi.mocked(supabase.rpc).mockClear();
    localStorage.clear();
    render(<MemoryRouter initialEntries={["/mortgage-check"]}><ResultView a={a} loan={1_400_000} years={25} refi={false} rates={rates} token="existing-inquiry" /><Location /></MemoryRouter>);
    const btn = await screen.findByRole("button", { name: "שלחו לי את התוצאות למייל" });
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("התוצאה נשלחה למייל"));
    expect(supabase.functions.invoke).toHaveBeenCalledWith("send-quick-result", { body: { token: "existing-inquiry" } });
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(screen.getByTestId("location").textContent).toBe("/mortgage-check");
    expect(localStorage.getItem("easymort_quick_check")).toBeNull();
  });

  it("continues a signed-in customer directly to case opening with the saved inquiry", async () => {
    vi.mocked(supabase.auth.getUser).mockResolvedValueOnce({
      data: { user: { id: "u1", email: "test@example.com", email_confirmed_at: "2026-12-06T00:00:00Z" } as never },
      error: null,
    });
    const token = "123e4567-e89b-42d3-a456-426614174000";
    render(<MemoryRouter><ResultView a={a} loan={1_400_000} years={25} refi={false} rates={rates} token={token} /></MemoryRouter>);
    const link = await screen.findByRole("link", { name: /בואו נתקדם למשכנתא שלכם/ });
    await waitFor(() => expect(link.getAttribute("href")).toBe(`/intake?quickCheck=${token}`));
    expect(screen.getAllByRole("link", { name: /בואו נתקדם למשכנתא שלכם/ })).toHaveLength(1);
  });

  it("keeps the case destination through sign-in for a guest", async () => {
    vi.mocked(supabase.auth.getUser).mockResolvedValueOnce({ data: { user: null }, error: null });
    const token = "123e4567-e89b-42d3-a456-426614174000";
    render(<MemoryRouter><ResultView a={a} loan={1_400_000} years={25} refi={false} rates={rates} token={token} /></MemoryRouter>);
    const link = await screen.findByRole("link", { name: /בואו נתקדם למשכנתא שלכם/ });
    expect(link.getAttribute("href")).toBe(`/auth?next=${encodeURIComponent(`/intake?quickCheck=${token}`)}`);
    expect(screen.getAllByRole("link", { name: /בואו נתקדם למשכנתא שלכם/ })).toHaveLength(1);
  });

  it("keeps the current question in the url and restores typed answers from the session", () => {
    sessionStorage.setItem(QUICK_CHECK_SESSION_KEY, JSON.stringify({ goal: "first", city: "חיפה" }));
    render(<MemoryRouter initialEntries={["/mortgage-check?step=city"]}><QuickCheckPage /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "באיזו עיר?" })).toBeTruthy();
    expect(screen.getByLabelText("עיר")).toHaveValue("חיפה");
    sessionStorage.clear();
  });

  it("prompts unsigned guests to verify their email via sign-in before emailing results", async () => {
    vi.mocked(supabase.auth.getUser).mockResolvedValueOnce({ data: { user: null }, error: null });
    render(<MemoryRouter initialEntries={["/mortgage-check"]}><ResultView a={a} loan={1_400_000} years={25} refi={false} rates={rates} token="existing-inquiry" /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "התוצאות יישלחו למייל אחרי התחברות" })).toBeTruthy();
    const link = await screen.findByRole("link", { name: /התחברו לשליחת התוצאות למייל/ });
    expect(link.getAttribute("href")).toBe("/auth?next=/mortgage-check?restore=1");
  });
});
