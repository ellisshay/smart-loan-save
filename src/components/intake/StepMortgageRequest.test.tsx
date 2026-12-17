import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import StepMortgageRequest, { mortgageRequestDefaults } from "./StepMortgageRequest";

describe("reuse mortgage answers in the same case", () => {
  it("carries the amount, maximum payment and previously supplied preferences", () => {
    expect(mortgageRequestDefaults({}, 1100000, 9000, { mainGoal: "stability", riskLevel: "low" })).toEqual({ requestedAmount: 1100000, maxPayment: 9000, goal: "stability", riskLevel: "low" });
  });
  it("fills blank autosaved values without overwriting explicit mortgage edits", () => {
    expect(mortgageRequestDefaults({ requestedAmount: undefined, maxPayment: NaN }, 1100000, 9000).requestedAmount).toBe(1100000);
    expect(mortgageRequestDefaults({ requestedAmount: 1200000, maxPayment: 8000, goal: "combined" }, 1100000, 9000, { mainGoal: "stability" })).toMatchObject({ requestedAmount: 1200000, maxPayment: 8000, goal: "combined" });
  });
  it("continues with carried answers without requiring the user to repeat or invent preferences", async () => {
    const onNext = vi.fn();
    const { container } = render(<StepMortgageRequest defaultValues={{}} suggestedAmount={1100000} suggestedMaxPayment={9000} previousPreferences={{ mainGoal: "stability", riskLevel: "low" }} onNext={onNext} onBack={() => {}} saving={false} />);
    expect(container.querySelector("details")).not.toHaveAttribute("open");
    expect(screen.queryByText("רמת סיכון")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "שמור והמשך ←" }));
    await waitFor(() => expect(onNext).toHaveBeenCalled());
    expect(onNext.mock.calls[0][0]).toMatchObject({ requestedAmount: 1100000, maxPayment: 9000, goal: "stability", riskLevel: "low" });
    expect(onNext.mock.calls[0][0].desiredPayment).toBeUndefined();
  });
  it("opens editing when the required amount is missing", () => {
    const { container } = render(<StepMortgageRequest defaultValues={{}} onNext={() => {}} onBack={() => {}} saving={false} />);
    expect(container.querySelector("details")).toHaveAttribute("open");
  });
});