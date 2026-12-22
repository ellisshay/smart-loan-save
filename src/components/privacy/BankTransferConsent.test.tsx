import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ given: false, record: vi.fn(), has: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: { id: "owner-1" } } }) } },
}));
vi.mock("@/lib/privacy", () => ({
  hasConsent: async (...args: unknown[]) => { mock.has(...args); return mock.given; },
  recordConsent: async (...args: unknown[]) => { mock.record(...args); return true; },
}));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));

import BankTransferConsent from "./BankTransferConsent";
import { nextAction } from "@/lib/mortgage/nextAction";

const renderIt = (props: Parameters<typeof BankTransferConsent>[0]) =>
  render(<MemoryRouter><BankTransferConsent {...props} /></MemoryRouter>);

beforeEach(() => { vi.clearAllMocks(); mock.given = false; });

describe("BankTransferConsent", () => {
  it("is a separate, unticked consent that explains who receives the data", async () => {
    renderIt({ caseId: "case-1" });
    const box = await screen.findByRole("checkbox");
    expect(box).not.toBeChecked();
    expect(screen.getByText(/לבנקים ולגופי מימון חוץ-בנקאיים/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "שמירת ההסכמה" })).toBeDisabled();
    expect(mock.has).toHaveBeenCalledWith("owner-1", "bank_data_transfer");
  });

  it("records only bank_data_transfer, for the signed-in customer and this case", async () => {
    renderIt({ caseId: "case-1" });
    fireEvent.click(await screen.findByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "שמירת ההסכמה" }));
    await waitFor(() => expect(mock.record).toHaveBeenCalledTimes(1));
    expect(mock.record).toHaveBeenCalledWith("owner-1", "bank_data_transfer", "case-1");
    expect(await screen.findByRole("status")).toHaveTextContent("נתתם הסכמה");
  });

  it("shows the given state without a checkbox", async () => {
    mock.given = true;
    renderIt({ caseId: "case-1" });
    expect(await screen.findByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("staff completing a case by phone cannot give it for the customer", async () => {
    renderIt({ caseId: "case-1", staffMode: true });
    expect(screen.getByText(/צוות לא יכול לתת אותה בשמו/)).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(mock.has).not.toHaveBeenCalled();
    expect(mock.record).not.toHaveBeenCalled();
  });
});

describe("next action for a missing bank consent", () => {
  const base = { status: "InAnalysis", caseType: "new" as const, intakeComplete: true, paymentSucceeded: true, missingDocs: 0, docsNeedUpdate: 0, offersCount: 0, selectedOffer: false };

  it("asks for it once the case is paid and complete", () => {
    const next = nextAction({ ...base, bankConsentGiven: false });
    expect(next.title).toContain("הסכמה להעברת התיק לבנקים");
    expect(next.cta?.href).toBe("/dashboard/documents");
  });

  it("does not ask when given or not known", () => {
    expect(nextAction({ ...base, bankConsentGiven: true }).title).not.toContain("הסכמה");
    expect(nextAction({ ...base, bankConsentGiven: null }).title).not.toContain("הסכמה");
    expect(nextAction(base).title).not.toContain("הסכמה");
  });

  it("payment and missing documents still come first", () => {
    expect(nextAction({ ...base, paymentSucceeded: false, bankConsentGiven: false }).cta?.href).toBe("/dashboard/payment");
    expect(nextAction({ ...base, missingDocs: 1, bankConsentGiven: false }).cta?.href).toBe("/intake?step=documents");
  });
});
