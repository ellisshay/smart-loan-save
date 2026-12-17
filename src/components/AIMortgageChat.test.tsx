import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import AIMortgageChat from "./AIMortgageChat";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { getUser: async () => ({ data: { user: null } }) } },
}));

describe("EasyBot on a phone form", () => {
  it("stays off the payment page until a wider screen", () => {
    render(<MemoryRouter initialEntries={["/dashboard/payment"]}><AIMortgageChat /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "EasyBot" }).className).toContain("hidden");
  });

  it("stays available on the dashboard overview", () => {
    render(<MemoryRouter initialEntries={["/dashboard"]}><AIMortgageChat /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "EasyBot" }).className).not.toContain("hidden");
  });
});
