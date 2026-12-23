import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { describe, expect, it, vi } from "vitest";

// A dummy string that exists only in this test. The real wording is legal text and
// comes only from src/data/serviceDisclosure.ts once it is approved.
const DUMMY = "טקסט דמה לבדיקת מיקום בלבד";
vi.mock("@/data/serviceDisclosure", () => ({ SERVICE_DISCLOSURE: "טקסט דמה לבדיקת מיקום בלבד" }));

vi.mock("@/hooks/useDashboardCase", () => ({
  useDashboardCase: () => ({
    caseId: "case-1", caseType: "new", loading: false, staffMode: false, intakeComplete: false,
    intakeData: { personal: { borrower1: { firstName: "דנה", lastName: "לוי", phone: "0501234567", email: "dana@example.com" } } },
  }),
}));
vi.mock("@/lib/docsComplete", () => ({ countMissingDocs: async () => 4 }));
vi.mock("@/integrations/supabase/client", () => {
  const result = { data: null, error: null };
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "eq", "order", "limit", "in", "gte", "lte", "neq", "is"]) chain[m] = () => chain;
  chain.single = async () => ({ data: { status: "Draft", payment_succeeded: false }, error: null });
  chain.maybeSingle = async () => result;
  chain.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(ok);
  return {
    supabase: {
      from: () => chain,
      rpc: async () => result,
      functions: { invoke: async () => result },
      auth: {
        getUser: async () => ({ data: { user: null } }),
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: async () => ({}),
      },
    },
  };
});

const disclosure = () => screen.getByRole("complementary", { name: "גילוי נאות" });

describe("service disclosure placement", () => {
  it("is in the site footer", async () => {
    const { default: Layout } = await import("@/components/Layout");
    render(<HelmetProvider><MemoryRouter initialEntries={["/about"]}><Layout><p>תוכן</p></Layout></MemoryRouter></HelmetProvider>);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("complementary", { name: "גילוי נאות" }).textContent).toBe(DUMMY);
  });

  it("is on the pricing page", async () => {
    const { default: PricingPage } = await import("@/pages/PricingPage");
    render(<MemoryRouter><PricingPage /></MemoryRouter>);
    expect(disclosure().textContent).toBe(DUMMY);
  });

  it("is on the payment page, before the pay button", async () => {
    const { default: DashboardPayment } = await import("@/pages/dashboard/DashboardPayment");
    render(<MemoryRouter><DashboardPayment /></MemoryRouter>);
    const pay = await waitFor(() => screen.getByRole("button", { name: /לתשלום ₪3,450/ }));
    const box = disclosure();
    expect(box.textContent).toBe(DUMMY);
    expect(box.compareDocumentPosition(pay) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
