import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { readFileSync } from "node:fs";

const state = { user: { id: "u1" } as { id: string } | null, roles: [] as string[], aal: "aal1", factors: [] as { id: string; status: string }[] };

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: state.user } }),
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

beforeEach(() => { state.user = { id: "u1" }; state.roles = []; state.aal = "aal1"; state.factors = []; });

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
