import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import StepProperty from "./StepProperty";

const amountInputs = () => screen.getAllByRole("spinbutton") as HTMLInputElement[];

describe("property step amounts", () => {
  it("shows the amounts carried from the first check and keeps price, equity and mortgage in step", async () => {
    render(<StepProperty defaultValues={{ propertyCity: "נתניה", purchasePrice: 2_850_000, ownEquity: 1_800_000, requestedMortgage: 1_050_000 }} onNext={vi.fn()} onBack={vi.fn()} saving={false} />);
    const [price, equity, mortgage] = amountInputs();
    expect(screen.getByDisplayValue("נתניה")).toBeTruthy();
    expect([price.value, equity.value, mortgage.value]).toEqual(["2850000", "1800000", "1050000"]);

    fireEvent.change(price, { target: { value: "2700000" } });
    await vi.waitFor(() => expect(mortgage.value).toBe("900000"));
    fireEvent.change(equity, { target: { value: "1000000" } });
    await vi.waitFor(() => expect(mortgage.value).toBe("1700000"));
    fireEvent.change(mortgage, { target: { value: "1100000" } });
    await vi.waitFor(() => expect(equity.value).toBe("1600000"));
    expect(screen.getByText("41%")).toBeTruthy();
  });
});
