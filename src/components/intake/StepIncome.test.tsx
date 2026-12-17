import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import StepIncome from "./StepIncome";

describe("intake invalid submission", () => {
  it("opens collapsed employer details before returning focus to an invalid saved answer", async () => {
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    Element.prototype.scrollIntoView = vi.fn();
    const onNext = vi.fn();
    const { container } = render(<StepIncome defaultValues={{ employmentStatus: "salaried", occupation: "מנהל", monthlyNetIncome: 25000, hasAdditionalIncome: "no", workSeniority: -1 }} onNext={onNext} onBack={() => {}} saving={false} hasBorrower2={false} />);
    const field = container.querySelector('[name="workSeniority"]');
    const details = field?.closest("details");
    expect(details).not.toHaveAttribute("open");
    fireEvent.submit(container.querySelector("form")!);
    const dialog = await screen.findByRole("alertdialog");
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.click(dialog.querySelector("button")!);
    await waitFor(() => {
      expect(details).toHaveAttribute("open");
      expect(document.activeElement).toBe(field);
    });
    expect(field).toHaveAttribute("aria-invalid", "true");
    vi.unstubAllGlobals();
  });
  it("does not save incomplete income and returns focus to the missing field", async () => {
    vi.stubGlobal("CSS", { escape: (value: string) => value });
    Element.prototype.scrollIntoView = vi.fn();
    const onNext = vi.fn();
    const { container } = render(<StepIncome defaultValues={{ employmentStatus: "salaried", occupation: "", monthlyNetIncome: 25000, hasAdditionalIncome: "no" }} onNext={onNext} onBack={() => {}} saving={false} hasBorrower2={false} />);
    const form = container.querySelector("form");
    if (!form) throw new Error("Income form missing");
    fireEvent.submit(form);
    const dialog = await screen.findByRole("alertdialog");
    expect(onNext).not.toHaveBeenCalled();
    fireEvent.click(dialog.querySelector("button") as HTMLButtonElement);
    await waitFor(() => expect(document.activeElement).toBe(container.querySelector('[name="occupation"]')));
    vi.unstubAllGlobals();
  });
});
describe("household income and second borrower", () => {
  const total = (c: HTMLElement) => c.textContent?.match(/סה״כ הכנסה נטו משק בית:\s*₪([\d,]+)/)?.[1];

  it("the shown total adds both borrowers and counts additional income only when marked yes", () => {
    const { container } = render(<StepIncome defaultValues={{ employmentStatus: "salaried", monthlyNetIncome: 49100, hasAdditionalIncome: "no", b2EmploymentStatus: "self_employed", b2MonthlyNetIncome: 35000, b2HasAdditionalIncome: "no" }} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={true} />);
    expect(total(container)).toBe((84100).toLocaleString());
  });

  it("a removed second borrower no longer adds to the total", () => {
    const { container } = render(<StepIncome defaultValues={{ employmentStatus: "salaried", monthlyNetIncome: 20000, hasAdditionalIncome: "no", b2MonthlyNetIncome: 35000, b2HasAdditionalIncome: "yes", b2AdditionalIncomeAmount: 4000 }} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={false} />);
    expect(total(container)).toBe((20000).toLocaleString());
  });

  it("a self employed second borrower can add the business, not an employer", () => {
    render(<StepIncome defaultValues={{ employmentStatus: "salaried", monthlyNetIncome: 20000, hasAdditionalIncome: "no", b2EmploymentStatus: "self_employed", b2MonthlyNetIncome: 35000 }} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={true} />);
    const summary = screen.getByText("פרטי מעסיק וותק של לווה 2 (לא חובה)");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
    expect(screen.getByText("שם העסק")).toBeInTheDocument();
    expect(screen.getByText("ותק עסק (חודשים)")).toBeInTheDocument();
  });

  it("a pensioner second borrower is not asked for a workplace", () => {
    render(<StepIncome defaultValues={{ employmentStatus: "salaried", monthlyNetIncome: 20000, hasAdditionalIncome: "no", b2EmploymentStatus: "pensioner", b2MonthlyNetIncome: 8000 }} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={true} />);
    expect(screen.queryByText("שם העסק")).toBeNull();
    expect(container_has_label("הכנסה נטו חודשית של לווה 2 (₪)")).toBe(true);
    expect(container_has_label("מקום עבודה")).toBe(false);
  });

  it("shows the essential salaried questions first and opens optional payroll details on demand", () => {
    render(<StepIncome defaultValues={{ employmentStatus: "salaried", monthlyNetIncome: 20000, hasAdditionalIncome: "no" }} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={false} />);
    const summary = screen.getByText("פרטי מעסיק ושכר נוסף (לא חובה)");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    expect(screen.getByText("הכנסה נטו חודשית (₪) *")).toBeInTheDocument();
    fireEvent.click(summary);
    expect(summary.closest("details")).toHaveAttribute("open");
    expect(screen.getByText("שכר ברוטו (₪)")).toBeInTheDocument();
  });

  it("the button says where it leads, not that a result is ready", () => {
    render(<StepIncome defaultValues={{ employmentStatus: "salaried", monthlyNetIncome: 20000 }} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={false} />);
    expect(screen.getByRole("button", { name: /המשך לשלב ההתחייבויות/ })).toBeInTheDocument();
    expect(screen.queryByText(/וקבל תוצאה/)).toBeNull();
  });
});

function container_has_label(text: string) {
  // Borrower 1 is salaried here and has its own "מקום עבודה" field; count only labels inside the borrower 2 section.
  const heading = [...document.querySelectorAll("h3")].find((h) => h.textContent?.includes("לווה 2"));
  const section = heading?.parentElement;
  return !!section && [...section.querySelectorAll("label")].some((l) => l.textContent?.trim() === text);
}

describe("estimate versus detailed income (#44)", () => {
  const shown = (c: HTMLElement) => c.textContent?.match(/סה״כ הכנסה נטו משק בית:\s*₪([\d,]+)/)?.[1];
  it("two borrowers 15,000 + 10,000 with a 25,000 estimate show 25,000 and explain the estimate is replaced", () => {
    const { container } = render(<StepIncome defaultValues={{ employmentStatus: "salaried", monthlyNetIncome: 15000, hasAdditionalIncome: "no", b2EmploymentStatus: "salaried", b2MonthlyNetIncome: 10000 }} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={true} estimatedHouseholdIncome={25000} />);
    expect(shown(container)).toBe((25000).toLocaleString());
    expect(container.textContent).toContain("מחליף את האומדן");
  });
  it("labels each borrower's own income, not a combined total", () => {
    render(<StepIncome defaultValues={{}} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={true} />);
    expect(screen.getByText("הכנסה נטו חודשית של לווה 1 (₪) *")).toBeInTheDocument();
    expect(screen.getByText("הכנסה נטו חודשית של לווה 2 (₪)")).toBeInTheDocument();
    expect(screen.queryByText(/כוללת/)).toBeNull();
  });
  it("flags a missing second borrower income instead of filling it from the estimate", () => {
    const { container } = render(<StepIncome defaultValues={{ monthlyNetIncome: 15000 }} onNext={() => {}} onBack={() => {}} saving={false} hasBorrower2={true} estimatedHouseholdIncome={25000} />);
    expect(shown(container)).toBe((15000).toLocaleString());
    expect(container.textContent).toContain("חסרה הכנסה נטו של לווה 2");
  });
});
