import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from "vitest";
import QuickCheckPage from "./QuickCheckPage";
import { QUICK_CHECK_SESSION_KEY } from "@/lib/quickCheckSession";
import { supabase } from "@/integrations/supabase/client";

const rates = { prime: 6, fixed_not_linked: 5, fixed_linked: 3, variable_5: 5, cpi_annual: 2.5, updated_at: "2026-12-01" };
vi.mock("@/integrations/supabase/client", () => {
  const q: Record<string, unknown> = {};
  q.select = () => q; q.order = () => q; q.limit = () => q;
  q.maybeSingle = () => Promise.resolve({ data: { prime: 6, fixed_not_linked: 5, fixed_linked: 3, variable_5: 5, cpi_annual: 2.5, updated_at: "2026-12-01" } });
  return {
    supabase: {
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
      functions: { invoke: vi.fn() },
      rpc: vi.fn(),
      from: vi.fn(() => q),
    },
  };
});

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  window.scrollTo = () => {};
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.mocked(supabase.rpc).mockReset();
  sessionStorage.clear();
  localStorage.clear();
  void rates;
});

function Where() { const l = useLocation(); return <div data-testid="where">{l.pathname + l.search}</div>; }

/** Starts on the last question with all earlier answers in the tab, like a visitor who answered them. */
function renderAtLastQuestion() {
  sessionStorage.setItem(QUICK_CHECK_SESSION_KEY, JSON.stringify({ goal: "first", timing: "3m", propertyType: "apartment", city: "חיפה", value: 2_000_000, equity: 600_000, borrowers: "2", income: 30_000, obligations: 0 }));
  return render(
    <MemoryRouter initialEntries={["/mortgage-check?step=income"]}>
      <Routes><Route path="*" element={<><QuickCheckPage /><Where /></>} /></Routes>
    </MemoryRouter>,
  );
}

describe("quick check: result before contact details", () => {
  it("has no contact question and no consent before the result", () => {
    renderAtLastQuestion();
    expect(screen.getByRole("heading", { name: "הכנסה והחזרים" })).toBeTruthy();
    expect(screen.queryByLabelText("שם פרטי")).toBeNull();
    expect(screen.queryByLabelText("טלפון נייד")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("button", { name: "הצג לי את התוצאה" })).not.toBeDisabled();
  });

  it("shows the result without saving anything on the server", async () => {
    renderAtLastQuestion();
    fireEvent.click(screen.getByRole("button", { name: "הצג לי את התוצאה" }));
    expect(await screen.findByRole("heading", { name: "מה תרצו לעשות עם התוצאה?" }, { timeout: 5000 })).toBeTruthy();
    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(localStorage.getItem("easymort_quick_check")).toBeNull();
    expect(screen.getAllByText(/החזר חודשי משוער/).length).toBeGreaterThan(0);
    for (const label of ["המשך לפתיחת תיק", "קבלת התוצאה במייל", "שמירת התוצאה"]) expect(screen.getByRole("button", { name: label })).toBeTruthy();
  });

  it("saves only with name, phone and consent, then continues to case opening", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: "tok-123", error: null } as never);
    renderAtLastQuestion();
    fireEvent.click(screen.getByRole("button", { name: "הצג לי את התוצאה" }));
    fireEvent.click(await screen.findByRole("button", { name: "המשך לפתיחת תיק" }, { timeout: 5000 }));

    fireEvent.change(screen.getByLabelText("שם פרטי"), { target: { value: "דנה" } });
    fireEvent.change(screen.getByLabelText("טלפון נייד"), { target: { value: "050-1234567" } });
    fireEvent.click(screen.getByRole("button", { name: "שמירה והמשך" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("יש לאשר את שמירת הפרטים");
    expect(supabase.rpc).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: "אישור שמירת הפרטים" }));
    fireEvent.click(screen.getByRole("button", { name: "שמירה והמשך" }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledTimes(1));
    const [fn, args] = vi.mocked(supabase.rpc).mock.calls[0] as unknown as [string, { _answers: Record<string, unknown> }];
    expect(fn).toBe("save_quick_check_inquiry");
    expect(args._answers).toMatchObject({ goal: "first", firstName: "דנה", phone: "0501234567", value: 2_000_000 });
    await waitFor(() => expect(screen.getByTestId("where").textContent).toBe(`/auth?next=${encodeURIComponent("/intake?quickCheck=tok-123")}`));
    expect(JSON.parse(localStorage.getItem("easymort_quick_check") || "{}").token).toBe("tok-123");
  });

  it("rejects an invalid phone before saving", async () => {
    renderAtLastQuestion();
    fireEvent.click(screen.getByRole("button", { name: "הצג לי את התוצאה" }));
    fireEvent.click(await screen.findByRole("button", { name: "שמירת התוצאה" }, { timeout: 5000 }));
    fireEvent.change(screen.getByLabelText("שם פרטי"), { target: { value: "דנה" } });
    fireEvent.change(screen.getByLabelText("טלפון נייד"), { target: { value: "123" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "אישור שמירת הפרטים" }));
    fireEvent.click(screen.getByRole("button", { name: "שמירה והמשך" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("נייד ישראלי");
    expect(supabase.rpc).not.toHaveBeenCalled();
  });

  it("after saving, the regular email and case options appear with the saved inquiry", async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: "tok-9", error: null } as never);
    renderAtLastQuestion();
    fireEvent.click(screen.getByRole("button", { name: "הצג לי את התוצאה" }));
    fireEvent.click(await screen.findByRole("button", { name: "שמירת התוצאה" }, { timeout: 5000 }));
    fireEvent.change(screen.getByLabelText("שם פרטי"), { target: { value: "דנה" } });
    fireEvent.change(screen.getByLabelText("טלפון נייד"), { target: { value: "0501234567" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "אישור שמירת הפרטים" }));
    fireEvent.click(screen.getByRole("button", { name: "שמירה והמשך" }));
    expect(await screen.findByText(/התוצאה נשמרה/)).toBeTruthy();
    const link = screen.getByRole("link", { name: /בואו נתקדם למשכנתא שלכם/ });
    expect(link.getAttribute("href")).toBe(`/auth?next=${encodeURIComponent("/intake?quickCheck=tok-9")}`);
    expect(screen.getByRole("heading", { name: "דנה, זו התוצאה שלך" })).toBeTruthy();
  });
});
