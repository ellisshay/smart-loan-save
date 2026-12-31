import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ServiceDisclosure from "./ServiceDisclosure";

describe("ServiceDisclosure", () => {
  it("shows nothing while the approved text is missing", () => {
    const { container } = render(<ServiceDisclosure text="   " />);
    expect(container.innerHTML).toBe("");
  });

  it("shows the approved text as is", () => {
    render(<ServiceDisclosure text={"שורה ראשונה\nשורה שנייה"} />);
    const box = screen.getByRole("complementary", { name: "גילוי נאות" });
    expect(box.textContent).toBe("שורה ראשונה\nשורה שנייה");
  });
});
