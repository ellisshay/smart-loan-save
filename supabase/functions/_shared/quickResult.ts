// Server-side quick-check result computation from saved quiz_sessions + market_rates.
// Never trusts client-submitted names, LTV/DTI metrics, or mix figures.

export function quickResultContinuationUrl(siteUrl: string, token: string) {
  return `${siteUrl.replace(/\/+$/, "")}/intake?quickCheck=${encodeURIComponent(token)}`;
}

export type MarketRatesRow = {
  prime?: number | string | null;
  fixed_not_linked?: number | string | null;
  fixed_linked?: number | string | null;
  variable_5?: number | string | null;
  cpi_annual?: number | string | null;
};

export type ComputedMix = { name: string; risk: string; monthly: number; total: number };
export type ComputedQuickResult = {
  first_name: string;
  ltv: number | null;
  dti: number | null;
  mixes: ComputedMix[];
};

type TrackKey = "prime" | "fixed_not_linked" | "fixed_linked" | "variable_5";

const SHARES: Array<{ name: string; shares: Partial<Record<TrackKey, number>> }> = [
  { name: "תמהיל יציב", shares: { fixed_not_linked: 0.5, fixed_linked: 0.2, prime: 0.3 } },
  { name: "תמהיל מאוזן", shares: { fixed_not_linked: 0.34, prime: 0.33, variable_5: 0.33 } },
  { name: "תמהיל גמיש", shares: { prime: 0.5, variable_5: 0.3, fixed_not_linked: 0.2 } },
];

const VARIABLE_KEYS: readonly TrackKey[] = ["prime", "variable_5"];
const LINKED_KEYS: readonly TrackKey[] = ["fixed_linked"];

const posNum = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};
const finiteNum = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

function pmt(balance: number, annualRate: number, months: number): number {
  if (months <= 0 || !(balance > 0)) return 0;
  const m = annualRate / 1200;
  return m ? (balance * m) / (1 - Math.pow(1 + m, -months)) : balance / months;
}

function simulateTrack(balance: number, baseRate: number, months: number, linked: boolean, cpiAnnual: number) {
  const n = Math.min(480, Math.ceil(Math.max(0, months)));
  if (!(balance > 0) || !n) return { firstPayment: 0, totalPaid: 0 };
  const factor = linked ? Math.pow(1 + cpiAnnual / 100, 1 / 12) : 1;
  let bal = balance;
  let firstPayment = 0;
  let totalPaid = 0;
  for (let m = 1; m <= n && bal > 0.005; m++) {
    bal *= factor;
    const payment = pmt(bal, baseRate, n - m + 1);
    const interest = bal * (baseRate / 1200);
    const principal = Math.min(bal, payment - interest);
    bal -= principal;
    const actual = principal + interest;
    if (m === 1) firstPayment = actual;
    totalPaid += actual;
  }
  return { firstPayment, totalPaid };
}

export function computeQuickResultFromSession(
  quizData: unknown,
  rates: MarketRatesRow | null | undefined,
): ComputedQuickResult | null {
  const qd = (quizData && typeof quizData === "object" ? quizData : null) as Record<string, unknown> | null;
  const qc = (qd?.quick_check && typeof qd.quick_check === "object" ? qd.quick_check : null) as Record<string, unknown> | null;
  if (!qc) return null;

  const goal = String(qc.goal ?? "");
  if (!["first", "upgrade", "refi"].includes(goal)) return null;
  const refi = goal === "refi";
  const value = Math.max(0, finiteNum(qc.value) ?? 0);
  const equity = Math.max(0, finiteNum(qc.equity) ?? 0);
  const income = Math.max(0, finiteNum(qc.income) ?? 0);
  const obligations = Math.max(0, finiteNum(qc.obligations) ?? 0);
  const balance = Math.max(0, finiteNum(qc.balance) ?? 0);
  const yearsLeft = Math.max(0, finiteNum(qc.yearsLeft) ?? 0);
  const firstName = typeof qc.firstName === "string" ? qc.firstName.trim().slice(0, 40) : "";

  const loan = refi ? balance : Math.max(0, value - equity);
  const years = refi ? yearsLeft : 25;
  const ltv = !refi && value > 0 ? (loan / value) * 100 : null;

  const mixes: Array<ComputedMix & { exposure: number }> = [];
  if (rates && loan > 0 && years > 0) {
    const cpi = finiteNum(rates.cpi_annual);
    for (const def of SHARES) {
      const entries = Object.entries(def.shares) as [TrackKey, number][];
      let ok = true;
      let monthly = 0;
      let total = 0;
      let varAmt = 0;
      let linkAmt = 0;
      let sumAmt = 0;
      for (const [key, share] of entries) {
        const baseRate = posNum(rates[key]);
        if (baseRate === null) { ok = false; break; }
        const isLinked = LINKED_KEYS.includes(key);
        if (isLinked && cpi === null) { ok = false; break; }
        const amount = Math.round(loan * share);
        const sim = simulateTrack(amount, baseRate, years * 12, isLinked, cpi ?? 0);
        monthly += sim.firstPayment;
        total += sim.totalPaid;
        sumAmt += amount;
        if (VARIABLE_KEYS.includes(key)) varAmt += amount;
        if (isLinked) linkAmt += amount;
      }
      if (!ok || !(sumAmt > 0)) continue;
      const exposure = (varAmt + linkAmt * 0.5) / sumAmt;
      const risk = exposure < 0.45 ? "נמוך" : exposure < 0.7 ? "בינוני" : "גבוה";
      mixes.push({ name: def.name, risk, monthly, total, exposure });
    }
    mixes.sort((a, b) => a.exposure - b.exposure);
  }

  const balanced = mixes.find((m) => m.risk === "בינוני") ?? mixes[0];
  const dti = income > 0 && balanced ? ((balanced.monthly + obligations) / income) * 100 : null;

  return {
    first_name: firstName,
    ltv,
    dti,
    mixes: mixes.map(({ name, risk, monthly, total }) => ({ name, risk, monthly, total })),
  };
}