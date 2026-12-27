import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router-dom";
import { useEffect, useState } from "react";
import { readFileSync } from "node:fs";

const state = { user: { id: "u1" } as { id: string } | null, roles: [] as string[], aal: "aal1", factors: [] as { id: string; status: string }[] };
const auth = vi.hoisted(() => ({ getUser: vi.fn(), listener: null as null | ((event: string, session?: { user: { id: string } } | null) => void), unsubscribe: vi.fn() }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: auth.getUser,
      onAuthStateChange: (listener: (event: string, session?: { user: { id: string } } | null) => void) => {
        auth.listener = listener;
        return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
      },
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: state.aal }, error: null }),
        listFactors: async () => ({ data: { totp: state.factors, all: state.factors }, error: null }),
        enroll: async () => ({ data: { id: "f", totp: { qr_code: "data:,", secret: "SECRET" } }, error: null }),
        unenroll: async () => ({}),
      },
    },
    from: () => {
      let role = "";
      const q = { select: () => q, eq: (col: string, v: string) => { if (col === "role") role = v; return col === "role" ? Promise.resolve({ data: state.roles.includes(role) ? [{ role }] : [], error: null }) : q; } };
      return q;
    },
  },
}));
vi.mock("@/lib/privacy", () => ({ logAudit: async () => true }));

import StaffGate from "./StaffGate";

const renderGate = (area: "admin" | "advisor") =>
  render(<MemoryRouter><StaffGate area={area}><p>staff content</p></StaffGate></MemoryRouter>);

beforeEach(() => {
  state.user = { id: "u1" }; state.roles = []; state.aal = "aal1"; state.factors = [];
  auth.getUser.mockReset().mockImplementation(async () => ({ data: { user: state.user } }));
  auth.listener = null;
  auth.unsubscribe.mockClear();
});

describe("StaffGate", () => {
  it("blocks a user without the role", async () => {
    state.aal = "aal2";
    renderGate("admin");
    expect(await screen.findByText("אין גישה לאזור זה")).toBeInTheDocument();
    expect(screen.queryByText("staff content")).toBeNull();
  });

  it("an advisor cannot open the admin area", async () => {
    state.roles = ["mortgage_advisor"]; state.aal = "aal2";
    renderGate("admin");
    expect(await screen.findByText("אין גישה לאזור זה")).toBeInTheDocument();
  });

  it("asks staff without a factor to enroll, and shows nothing else", async () => {
    state.roles = ["mortgage_advisor"];
    renderGate("advisor");
    expect(await screen.findByText("הגדרת אימות דו-שלבי")).toBeInTheDocument();
    expect(screen.queryByText("staff content")).toBeNull();
  });

  it("asks enrolled staff for a code", async () => {
    state.roles = ["admin"]; state.factors = [{ id: "f1", status: "verified" }];
    renderGate("admin");
    expect(await screen.findByLabelText("קוד בן 6 ספרות מאפליקציית האימות")).toBeInTheDocument();
    expect(screen.queryByText("staff content")).toBeNull();
  });

  it("opens for the right role after two-step verification", async () => {
    state.roles = ["mortgage_advisor"]; state.aal = "aal2";
    renderGate("advisor");
    expect(await screen.findByText("staff content")).toBeInTheDocument();
  });

  it.each(["admin", "advisor"] as const)("keeps %s content mounted and checks only once across route and query changes", async (area) => {
    state.roles = [area === "admin" ? "admin" : "mortgage_advisor"]; state.aal = "aal2";
    const mounted = vi.fn();
    function Content() {
      const [collapsed, setCollapsed] = useState(false);
      const location = useLocation();
      useEffect(() => { mounted(); }, []);
      return <>
        <button onClick={() => setCollapsed(true)}>collapse</button>
        <p>{collapsed ? "collapsed" : "expanded"}</p>
        <p>{location.pathname + location.search}</p>
        <Link to="/staff/cases?caseId=one">case one</Link>
        <Link to="/staff/cases?caseId=two">case two</Link>
      </>;
    }
    render(<MemoryRouter initialEntries={["/staff"]}><StaffGate area={area}><Content /></StaffGate></MemoryRouter>);
    await screen.findByText("expanded");
    const calls = auth.getUser.mock.calls.length;
    fireEvent.click(screen.getByText("collapse"));
    fireEvent.click(screen.getByText("case one"));
    expect(await screen.findByText("/staff/cases?caseId=one")).toBeInTheDocument();
    fireEvent.click(screen.getByText("case two"));
    expect(await screen.findByText("/staff/cases?caseId=two")).toBeInTheDocument();
    expect(screen.getByText("collapsed")).toBeInTheDocument();
    expect(screen.queryByText("בודק הרשאות...")).toBeNull();
    expect(mounted).toHaveBeenCalledTimes(1);
    expect(auth.getUser).toHaveBeenCalledTimes(calls);
  });

  it("rechecks access on an auth change and blocks a removed role", async () => {
    state.roles = ["admin"]; state.aal = "aal2";
    const view = renderGate("admin");
    await screen.findByText("staff content");
    state.roles = [];
    act(() => { auth.listener?.("USER_UPDATED"); });
    expect(screen.queryByText("staff content")).toBeNull();
    expect(await screen.findByText("אין גישה לאזור זה")).toBeInTheDocument();
    view.unmount();
    expect(auth.unsubscribe).toHaveBeenCalled();
  });

  it.each(["SIGNED_IN", "TOKEN_REFRESHED", "USER_UPDATED"])("preserves content during same-user %s and still rechecks access", async (event) => {
    state.roles = ["admin"]; state.aal = "aal2";
    renderGate("admin");
    await screen.findByText("staff content");
    const calls = auth.getUser.mock.calls.length;
    let finish!: (value: { data: { user: { id: string } } }) => void;
    auth.getUser.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    act(() => { auth.listener?.(event, { user: { id: "u1" } }); });
    expect(screen.getByText("staff content")).toBeInTheDocument();
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    expect(screen.getByText("staff content")).toBeInTheDocument();
    expect(auth.getUser.mock.calls.length).toBeGreaterThan(calls);
    state.roles = [];
    await act(async () => { finish({ data: { user: { id: "u1" } } }); });
    expect(await screen.findByText("אין גישה לאזור זה")).toBeInTheDocument();
  });

  it("sign-out returns to auth with the latest route and cannot restore stale access", async () => {
    state.roles = ["admin"]; state.aal = "aal2";
    let finish!: (value: { data: { user: { id: string } } }) => void;
    function AuthDestination() { return <p>{useLocation().pathname + useLocation().search}</p>; }
    render(<MemoryRouter initialEntries={["/admin/cases?caseId=two"]}><AuthDestination /><StaffGate area="admin"><p>staff content</p></StaffGate></MemoryRouter>);
    await screen.findByText("staff content");
    auth.getUser.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    act(() => { auth.listener?.("TOKEN_REFRESHED"); });
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    state.user = null;
    act(() => { auth.listener?.("SIGNED_OUT"); });
    await screen.findByText("/auth?next=%2Fadmin%2Fcases%3FcaseId%3Dtwo");
    await act(async () => { finish({ data: { user: { id: "u1" } } }); });
    expect(screen.queryByText("staff content")).toBeNull();
  });

  it("both staff layouts are wrapped by the gate", () => {
    expect(readFileSync("src/components/AdminLayout.tsx", "utf8")).toContain('<StaffGate area="admin">');
    expect(readFileSync("src/components/staff/TeamLayout.tsx", "utf8")).toContain('<StaffGate area="advisor">');
  });

  it("the advisor area loads no payment, consent or settings data", () => {
    const src = ["src/pages/team/TeamCasesList.tsx", "src/pages/team/TeamCaseDetail.tsx", "src/lib/teamCase.ts", "src/components/staff/TeamLayout.tsx"].map((p) => readFileSync(p, "utf8")).join("\n");
    expect(src).not.toMatch(/payment_succeeded|payment_attempts|consents|user_roles|["'`]\/admin|emails_sent/);
    expect(src).toContain('.eq("assigned_advisor_id", user.id)');
  });
});
