import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useIntakeForm } from "@/hooks/useIntakeForm";
const mock = vi.hoisted(() => ({ admin: false, eq: vi.fn(), rpc: vi.fn(), row: null as any }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getUser: async () => ({ data: { user: { id: "caller" } } }) },
  rpc: (...args: any[]) => mock.rpc(...args),
  from: () => { const q: any = { select: () => q, eq: (...args: any[]) => { mock.eq(...args); return q; }, maybeSingle: async () => ({ data: mock.row, error: null }) }; return q; },
} }));
vi.mock("@/lib/entryAttribution", () => ({ readEntryAttribution: () => null, withEntryAttribution: () => null }));
describe("staff intake access", () => {
  beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); mock.row = { id: "customer-case", current_step: 2, intake_data: { equity: { amount: 123000 } } }; mock.rpc.mockImplementation(async (name: string) => ({ data: name === "is_admin" ? mock.admin : null, error: null })); });
  it("keeps owner filtering for non-admin callers", async () => {
    mock.admin = false;
    const { result } = renderHook(() => useIntakeForm("new", "customer-case", false));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mock.eq).toHaveBeenCalledWith("user_id", "caller");
    expect(result.current.staffMode).toBe(false);
  });
  it("loads the exact case for verified admins without injecting their cached answers", async () => {
    mock.admin = true;
    localStorage.setItem("easymort_quick_check", JSON.stringify({ answers: { firstName: "Admin", value: 9999999 } }));
    const { result } = renderHook(() => useIntakeForm("new", "customer-case"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mock.rpc).toHaveBeenCalledWith("is_admin");
    expect(mock.eq).toHaveBeenCalledWith("id", "customer-case");
    expect(mock.eq).not.toHaveBeenCalledWith("user_id", "caller");
    expect(result.current.intakeData).toEqual(mock.row.intake_data);
    expect(result.current.currentStep).toBe(2);
    expect(result.current.staffMode).toBe(true);
    expect(mock.rpc).not.toHaveBeenCalledWith("update_case_safe", expect.anything());
  });
});
