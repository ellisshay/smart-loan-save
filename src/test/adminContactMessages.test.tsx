import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQuery: (...args: unknown[]) => query(...args) }));
vi.mock("@/hooks/useAdminCases", () => ({ useAdminCases: () => ({ cases: [], loading: false }) }));
vi.mock("@/components/quickcheck/EstimatedInquiries", () => ({ default: () => null }));
vi.mock("@/components/admin/OpsSnapshot", () => ({ default: () => null }));
vi.mock("@/components/admin/ReminderHistory", () => ({ default: () => null }));
import AdminDashboard from "@/pages/admin/AdminDashboard";
afterEach(cleanup);
const show = (state: object) => {
  query.mockReturnValue({ isFetching: false, refetch: vi.fn(), ...state });
  render(<MemoryRouter><AdminDashboard /></MemoryRouter>);
};
it("shows saved inquiry even when email failed", () => {
  show({ data: { total: 1, rows: [{ id: "test", name: "פניית בדיקה", phone: "0500000000", email: "test@example.com", message: "תוכן הפנייה", created_at: "2026-12-22T00:00:00Z", notify_status: "failed" }] } });
  expect(screen.getByRole("heading", { name: "פניית בדיקה" })).toBeInTheDocument();
  expect(screen.getByText("הפנייה נשמרה; משלוח ההתראה נכשל", { exact: false })).toBeInTheDocument();
});
it("shows loading without an empty-state claim", () => {
  show({ isPending: true });
  expect(screen.getByRole("status")).toHaveTextContent("טוענים פניות");
  expect(screen.queryByText("אין פניות להצגה")).not.toBeInTheDocument();
});
it("shows read failure instead of claiming no inquiries", () => {
  show({ isError: true });
  expect(screen.getByRole("alert")).toHaveTextContent("לא הצלחנו לטעון את הפניות");
  expect(screen.queryByText("אין פניות להצגה")).not.toBeInTheDocument();
});