import { useEffect, useMemo, useState } from "react";
import { quickResultMailMessage, readFunctionError } from "@/lib/functionErrors";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { readQuickCheckSession, sessionAnswers, stepFromList, writeQuickCheckSession } from "@/lib/quickCheckSession";
import { ChevronRight, Check, Home, Mail, ArrowLeft, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CONSENT_VERSIONS } from "@/lib/privacy";
import { buildMixes, dtiGrade, ltvGrade, missingRates, Rates, TRACK_LABEL, Mix, Grade, TrackKey, STRESS_RATE_POINTS, STRESS_CPI_POINTS } from "@/lib/quickCheck";
import { dtiBand, LTV_CAP, mortgageRoom } from "@/lib/mortgage/affordability";
import { newMortgageNeeds } from "@/lib/mortgage/engine";
import { FUNNEL_ICONS } from "@/components/quickcheck/FunnelIcons";
import { formatAmount, parseAmount } from "@/lib/quickCheckContact";
import { quickCheckContactError, saveQuickCheckInquiry } from "@/lib/quickCheckSave";
import { trackEvent } from "@/lib/analytics";
import { CHECK_DATA_CARRIES } from "@/lib/mortgageStarts";
import { quickCheckCasePath } from "@/lib/quickCheckContinuation";

type Goal = "first" | "upgrade" | "refi";
interface A {
  goal?: Goal; timing?: string; propertyType?: string; city?: string;
  value: number; equity: number; borrowers?: string; firstName: string; phone: string;
  income: number; obligations: number;
  balance: number; currentPayment: number; yearsLeft: number;
}
const nis = (v: number) => `₪${Math.round(v).toLocaleString("he-IL")}`;
const STORE = "easymort_quick_check";
const EXTRA_COSTS_RATE = 0.02; // estimate: lawyer, appraisal, bank fees
const ANIM = "animate-in fade-in slide-in-from-left-4 duration-200 motion-reduce:animate-none";

const WHY: Record<string, string> = {
  goal: "המטרה קובעת את כללי המימון שהבנקים מפעילים.",
  timing: "לוח הזמנים משפיע על הצורך באישור עקרוני מוקדם.",
  propertyType: "סוג הנכס משפיע על אחוז המימון האפשרי.",
  city: "האזור משפיע על שמאות ועל מדיניות הבנקים.",
  value: "שווי הנכס הוא הבסיס לחישוב אחוז המימון.",
  equity: "ההון העצמי קובע את גובה המשכנתא הנדרשת.",
  borrowers: "מספר הלווים משפיע על חישוב כושר ההחזר.",
  income: "ההכנסה וההחזרים הקיימים קובעים את יחס ההחזר להכנסה.",
  balance: "היתרה היא הסכום שיש למחזר.",
  currentPayment: "כך נשווה את ההחזר החדש לנוכחי.",
  yearsLeft: "התקופה משפיעה על ההחזר החודשי ועל העלות הכוללת.",
};

type Opt = { v: string; t: string; d: string; icon: string };
const OPTS: Record<string, Opt[]> = {
  goal: [
    { v: "first", t: "משכנתא ראשונה", d: "רוכשים דירה ראשונה", icon: "first" },
    { v: "upgrade", t: "משפרי דיור", d: "מוכרים או מחליפים דירה קיימת", icon: "upgrade" },
    { v: "refi", t: "מחזור משכנתא", d: "בודקים אם אפשר לשלם פחות", icon: "refi" },
  ],
  timing: [
    { v: "now", t: "בחודש הקרוב", d: "יש עסקה על הפרק", icon: "now" },
    { v: "3m", t: "תוך 3 חודשים", d: "מחפשים ברצינות", icon: "3m" },
    { v: "later", t: "בהמשך", d: "בודקים אפשרויות", icon: "later" },
    { v: "unknown", t: "לא יודע עדיין", d: "אפשר להמשיך גם כך", icon: "unknown" },
  ],
  propertyType: [
    { v: "apartment", t: "דירה", d: "יד שנייה בבניין קיים", icon: "apartment" },
    { v: "house", t: "בית פרטי", d: "צמוד קרקע", icon: "house" },
    { v: "new_build", t: "דירה מקבלן", d: "בבנייה או חדשה", icon: "new_build" },
    { v: "unknown", t: "לא יודע עדיין", d: "אפשר להמשיך גם כך", icon: "unknown" },
  ],
  borrowers: [
    { v: "1", t: "לווה אחד", d: "הכנסה אחת", icon: "b1" },
    { v: "2", t: "שני לווים", d: "בני זוג או שותפים", icon: "b2" },
    { v: "3", t: "שלושה ומעלה", d: "כולל ערבים או בני משפחה", icon: "b3" },
  ],
};

const GRADE_DOT: Record<Grade, string> = { "מצוין": "bg-success", "אפשרי": "bg-warning", "גבולי": "bg-destructive" };
const GRADE_LINE = {
  ltv: { "מצוין": "מימון נמוך – הבנקים יציעו את התנאים הטובים ביותר.", "אפשרי": "בטווח המקובל; עד 75% בדירה יחידה.", "גבולי": "מעל המימון המקובל – כדאי להגדיל הון עצמי." },
  dti: { "מצוין": "החזר נוח ביחס להכנסה.", "אפשרי": "בטווח שהבנקים מאשרים בדרך כלל.", "גבולי": "גבוה – הבנקים יבחנו את התיק בזהירות." },
} as const;
const RISK_BAR: Record<Mix["risk"], string> = { "נמוך": "bg-navy", "בינוני": "bg-primary", "גבוה": "bg-warning" };
/** Exposure to rate and CPI changes, from the mix composition. Not a price ranking. */
const EXPOSURE_TEXT: Record<Mix["risk"], string> = { "נמוך": "חשיפה נמוכה יחסית", "בינוני": "חשיפה בינונית", "גבוה": "חשיפה גבוהה יחסית" };
const TRACK_DOT: Record<TrackKey, string> = { prime: "bg-primary", fixed_not_linked: "bg-navy", fixed_linked: "bg-warning", variable_5: "bg-success" };
const PROS_CONS: Record<Mix["risk"], { pros: string[]; cons: string[] }> = {
  "נמוך": { pros: ["החזר צפוי לאורך זמן", "פחות חשיפה לשינויי ריבית"], cons: ["אם הריבית תרד, רוב ההחזר לא ירד איתה", "עמלת פירעון מוקדם אפשרית במסלול קבוע"] },
  "בינוני": { pros: ["איזון בין יציבות לגמישות", "אפשרות לפירעון חלקי בחלק מהמסלולים"], cons: ["חלק מההחזר עשוי להשתנות", "דורש מעקב אחרי תחנות יציאה"] },
  "גבוה": { pros: ["אם הריבית תרד, ההחזר יכול לרדת", "גמישות גבוהה לפירעון מוקדם"], cons: ["ההחזר עלול לעלות אם הריבית תעלה", "פחות ודאות לאורך השנים"] },
};

function GradePill({ g }: { g: Grade }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-0.5 text-sm font-bold text-foreground"><span className={`w-2.5 h-2.5 rounded-full ${GRADE_DOT[g]}`} aria-hidden="true" />{g}</span>;
}

function Cards({ name, opts, value, onPick }: { name: string; opts: Opt[]; value?: string; onPick: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={name} className="grid sm:grid-cols-2 gap-3">
      {opts.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} onClick={() => onPick(o.v)}
          className={`flex items-center gap-4 min-h-20 rounded-2xl border-2 p-4 text-right transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 ${value === o.v ? "border-primary bg-primary/10" : "border-border bg-card hover:border-primary/50"}`}>
          {FUNNEL_ICONS[o.icon]}
          <span><span className="block font-display font-bold text-foreground">{o.t}</span><span className="block text-sm text-muted-foreground">{o.d}</span></span>
        </button>
      ))}
    </div>
  );
}

function Money({ label, value, onChange, min, max, step, suffix = "₪", title, hint }: { label: string; value: number; onChange: (n: number) => void; min: number; max: number; step: number; suffix?: string; title?: string; hint?: string }) {
  return (
    <div className="space-y-3">
      {title && <div><p className="font-display text-xl font-bold text-foreground">{title}</p>{hint && <p className="mt-1 text-sm text-muted-foreground">{hint}</p>}</div>}
      <div className="flex items-baseline justify-center gap-2 rounded-2xl bg-muted/50 py-4">
        <input type="text" inputMode="numeric" aria-label={label} value={value ? formatAmount(value) : ""} maxLength={11} onChange={(e) => { const n = parseAmount(e.target.value); if (n !== null && n <= 100_000_000) onChange(n); }}
          className="w-full max-w-72 min-w-0 bg-transparent text-center font-display text-4xl font-black text-foreground focus:outline-none" dir="ltr" />
        <span className="text-xl font-bold text-muted-foreground">{suffix}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={Math.min(Math.max(value, min), max)} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-primary h-2" aria-label={`${label} – סליידר`} />
    </div>
  );
}

/** Live share of the income left for a mortgage payment, with the Bank of Israel 40% / 50% marks. */
function IncomeRoom({ income, obligations }: { income: number; obligations: number }) {
  const room = mortgageRoom(income, obligations);
  if (!room) return <p className="rounded-2xl bg-muted/50 p-4 text-sm text-muted-foreground">הזינו הכנסה חודשית כדי לראות כמה ממנה פנוי להחזר משכנתא.</p>;
  const free = Math.round(room.freeShare * 100), used = 100 - free;
  return (
    <div className="rounded-2xl border-2 border-primary/30 bg-primary/5 p-4 sm:p-5 space-y-4" aria-live="polite">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <p className="font-display text-xl font-bold text-foreground">פנוי להחזר משכנתא</p>
        <p className="font-display text-4xl font-black text-primary leading-none"><span dir="ltr">{free}%</span> <span className="text-base font-bold text-foreground">מההכנסה</span></p>
      </div>
      <div className="flex h-5 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${free}% מההכנסה פנויים להחזר משכנתא, ${used}% הולכים להחזרים קיימים`}>
        <div className="h-full bg-primary transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${free}%` }} />
        <div className="h-full bg-foreground/60 transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${used}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm font-bold text-foreground">
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-primary" aria-hidden="true" />הכנסה פנויה: {nis(room.disposable)}</span>
        <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full bg-foreground/60" aria-hidden="true" />החזרים קיימים: {nis(Math.min(obligations, income))} ({used}%)</span>
      </div>
      <dl className="grid gap-2 sm:grid-cols-2 text-sm">
        <div className="rounded-xl bg-card border border-border p-3"><dt className="text-muted-foreground">עד 40% מההכנסה הפנויה</dt><dd className="font-display text-lg font-bold text-foreground">עד {nis(room.cautionPayment)} בחודש</dd></div>
        <div className="rounded-xl bg-card border border-border p-3"><dt className="text-muted-foreground">תקרת בנק ישראל, 50%</dt><dd className="font-display text-lg font-bold text-foreground">עד {nis(room.ceilingPayment)} בחודש</dd></div>
      </dl>
      <p className="text-xs text-muted-foreground">לפי הוראת בנק ישראל 329, בנק אינו רשאי לאשר החזר משכנתא של יותר מ־50% מההכנסה הפנויה, והחזר של יותר מ־40% נחשב לסיכון גבוה. בחישוב נכללים החזרים קיימים שנותרו להם יותר מ־18 חודשים. אלה גבולות רגולטוריים ולא המלצה; כל בנק רשאי להחמיר.</p>
    </div>
  );
}

function Donut({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const C = 2 * Math.PI * 40; let off = 0;
  return (
    <svg viewBox="0 0 100 100" className="w-40 h-40 -rotate-90" role="img" aria-label={parts.map((p) => `${p.label} ${Math.round((p.value / total) * 100)}%`).join(", ")}>
      <circle cx="50" cy="50" r="40" fill="none" className="stroke-muted" strokeWidth="16" />
      {parts.map((p) => { const len = (p.value / total) * C; const el = <circle key={p.label} cx="50" cy="50" r="40" fill="none" className={p.color} strokeWidth="16" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} />; off += len; return el; })}
    </svg>
  );
}

const PROCESS = ["קולטים את הנתונים", "בודקים את אחוז המימון והיחס להכנסה", "משווים לריביות הממוצעות", "בונים לכם תמהילים"];

// Contact details are asked only after the result, and only if the visitor chooses to save or continue.
const NEW_STEPS = ["goal", "timing", "propertyType", "city", "value", "equity", "borrowers", "income"];
const REFI_STEPS = ["goal", "balance", "currentPayment", "yearsLeft", "borrowers", "income"];

const RATES_COLUMNS = "prime,fixed_not_linked,fixed_linked,variable_5,cpi_annual,updated_at";
type QuickResult = { token: string | null; rates: Rates; updated?: string };

export default function QuickCheckPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [a, setA] = useState<A>(() => ({ value: 2_000_000, equity: 600_000, firstName: "", phone: "", income: 20_000, obligations: 0, balance: 900_000, currentPayment: 5_500, yearsLeft: 20, ...sessionAnswers(readQuickCheckSession()) as Partial<A> }));
  const [why, setWhy] = useState(false);
  const [err, setErr] = useState("");
  const [interim, setInterim] = useState(false);
  const [processing, setProcessing] = useState(-1);
  const [result, setResult] = useState<QuickResult | null>(null);
  const set = (p: Partial<A>) => setA((s) => ({ ...s, ...p }));
  const refi = a.goal === "refi";

  // Restore a saved quick-check result after returning from sign-in to verify email.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("restore") !== "1") return;
    let saved: { token?: string; answers?: Partial<A> } | null = null;
    try { saved = JSON.parse(localStorage.getItem(STORE) || "null"); } catch { saved = null; }
    if (!saved?.token || !saved.answers) return;
    let cancelled = false;
    setA((s) => ({ ...s, ...saved!.answers }));
    supabase.from("market_rates")
      .select("prime,fixed_not_linked,fixed_linked,variable_5,cpi_annual,updated_at")
      .order("updated_at", { ascending: false }).limit(1).maybeSingle()
      .then(({ data: r }) => {
        if (!cancelled && r && saved?.token) {
          setResult({ token: saved.token, rates: r as unknown as Rates, updated: (r as { updated_at?: string }).updated_at });
        }
      });
    return () => { cancelled = true; };
  }, []);

  const steps = refi ? REFI_STEPS : NEW_STEPS;
  const stepParam = searchParams.get("step");
  const i = stepParam === "result" ? steps.length - 1 : stepFromList(steps, stepParam);
  const key = steps[i];
  const last = i === steps.length - 1;
  const loan = refi ? a.balance : Math.max(0, a.value - a.equity);
  const years = refi ? a.yearsLeft : 25;

  const pushStep = (step: string, replace = false) => {
    const next = new URLSearchParams(searchParams);
    next.set("step", step);
    setSearchParams(next, { replace, state: { qcStep: step } });
  };
  useEffect(() => {
    const prev = readQuickCheckSession();
    writeQuickCheckSession({ ...(prev || {}), ...a, ...(result?.token ? { __token: result.token } : {}) });
  }, [a, result]);
  useEffect(() => {
    if (searchParams.get("step")) return;
    pushStep(steps[0], true);
    // The first question replaces the entry so the browser Back key still leaves the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (searchParams.get("step") !== "result" || result) return;
    const session = readQuickCheckSession();
    // A refresh on the result recomputes it from the answers kept in this tab; nothing is fetched but rates.
    if (!session?.__token && !session?.goal) return;
    const token = session.__token ? String(session.__token) : null;
    let cancelled = false;
    supabase.from("market_rates")
      .select(RATES_COLUMNS)
      .order("updated_at", { ascending: false }).limit(1).maybeSingle()
      .then(({ data: r }) => {
        if (!cancelled && r) setResult({ token, rates: r as unknown as Rates, updated: (r as { updated_at?: string }).updated_at });
      });
    return () => { cancelled = true; };
  }, [searchParams, result]);

  const advance = () => { setWhy(false); pushStep(steps[Math.min(i + 1, steps.length - 1)]); };
  const back = () => {
    if (i === 0) return;
    setWhy(false);
    const state = window.history.state as { usr?: { qcStep?: string } } | null;
    if (state?.usr?.qcStep) window.history.back();
    else pushStep(steps[i - 1], true);
  };
  const next = () => { if (key === "borrowers" && !a.borrowers) { setErr("יש לבחור מספר לווים"); return; } setErr(""); key === "equity" ? setInterim(true) : advance(); };
  const pick = (k: keyof A) => (v: string) => {
    set({ [k]: v } as Partial<A>);
    if (k === "goal") {
      trackEvent("quick_check_start", { goal: v });
      setWhy(false);
      pushStep((v === "refi" ? REFI_STEPS : NEW_STEPS)[1]);
    } else setTimeout(advance, 150);
  };

  /** Shows the result from public rates only. Nothing is saved on the server here. */
  const showResult = async () => {
    if (key === "borrowers" && !a.borrowers) { setErr("יש לבחור מספר לווים"); return; }
    setErr(""); setProcessing(0); window.scrollTo({ top: 0 });
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const tick = reduce ? 400 : 850;
    const timer = (async () => { for (let s = 1; s <= PROCESS.length; s++) { await new Promise((r) => setTimeout(r, tick)); setProcessing(s); } })();
    try {
      const work = (async () => {
        const { data: r } = await supabase.from("market_rates").select(RATES_COLUMNS).order("updated_at", { ascending: false }).limit(1).maybeSingle();
        if (!r) throw new Error("rates");
        return r;
      })();
      const [r] = await Promise.all([work, timer]);
      // New answers mean a new result: an inquiry saved earlier in this tab no longer matches it.
      const session = { ...(readQuickCheckSession() || {}) };
      delete session.__token;
      writeQuickCheckSession({ ...session, ...a });
      await new Promise((res) => setTimeout(res, 300));
      setResult({ token: null, rates: r as unknown as Rates, updated: (r as { updated_at?: string }).updated_at });
      trackEvent("quick_check_result", { goal: a.goal });
      pushStep("result");
      window.scrollTo({ top: 0 });
    } catch {
      setErr("לא הצלחנו להציג את התוצאה כרגע. נסו שוב בעוד רגע.");
    } finally { setProcessing(-1); }
  };

  if (result && (stepParam === "result" || searchParams.get("restore") === "1")) return <ResultView a={a} loan={loan} years={years} refi={refi} rates={result.rates} updated={result.updated} token={result.token} />;

  if (processing >= 0) return (
    <div className="container py-16 max-w-md" role="status" aria-live="polite">
      <div className={`bg-card border border-border rounded-2xl p-6 space-y-4 ${ANIM}`}>
        <h1 className="font-display text-2xl font-bold text-foreground text-center">מכינים את התוצאה שלכם</h1>
        <ul className="space-y-3">
          {PROCESS.map((p, n) => (
            <li key={p} className="flex items-center gap-3">
              <span className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors ${n < processing ? "bg-success text-success-foreground" : "bg-muted"}`}>
                {n < processing ? <Check size={16} aria-hidden="true" /> : n === processing ? <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse motion-reduce:animate-none" aria-hidden="true" /> : null}
              </span>
              <span className={n <= processing ? "text-foreground font-bold" : "text-muted-foreground"}>{p}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  const pct = Math.round(((i + 1) / steps.length) * 100);
  const derived = key === "equity" ? `סכום המשכנתא הנדרש: ${nis(loan)}` : key === "value" ? `עם ${nis(a.equity)} הון עצמי: משכנתא של ${nis(Math.max(0, a.value - a.equity))}` : key === "yearsLeft" ? `כ-${a.yearsLeft * 12} תשלומים נותרו` : "";
  const q: Record<string, { title: string; body: JSX.Element }> = {
    goal: { title: "מה המטרה?", body: <Cards name="מטרה" opts={OPTS.goal} value={a.goal} onPick={pick("goal")} /> },
    timing: { title: "מתי צריך את הכסף?", body: <Cards name="מועד" opts={OPTS.timing} value={a.timing} onPick={pick("timing")} /> },
    propertyType: { title: "איזה נכס?", body: <Cards name="סוג נכס" opts={OPTS.propertyType} value={a.propertyType} onPick={pick("propertyType")} /> },
    city: { title: "באיזו עיר?", body: <div className="space-y-3"><input aria-label="עיר" className="w-full h-14 rounded-xl border border-input bg-background px-4 text-lg" value={a.city === "unknown" ? "" : a.city || ""} onChange={(e) => set({ city: e.target.value })} placeholder="שם העיר" /><Button variant="outline" onClick={() => { set({ city: "unknown" }); advance(); }}>לא ידוע עדיין</Button></div> },
    value: { title: "מה שווי הנכס?", body: <Money label="שווי הנכס" value={a.value} onChange={(v) => set({ value: v })} min={300_000} max={10_000_000} step={50_000} /> },
    equity: { title: "כמה הון עצמי יש לכם?", body: <Money label="הון עצמי" value={a.equity} onChange={(v) => set({ equity: v })} min={0} max={Math.max(a.value, 500_000)} step={10_000} /> },
    borrowers: { title: "כמה לווים?", body: <Cards name="לווים" opts={OPTS.borrowers} value={a.borrowers} onPick={(v) => set({ borrowers: v })} /> },
    income: { title: "הכנסה והחזרים", body: <div className="space-y-5">
      <div className="rounded-2xl border border-border p-4 sm:p-5"><Money title="הכנסה חודשית נטו" hint="של כל הלווים יחד, בהערכה" label="הכנסה חודשית נטו משוערת של כל הלווים" value={a.income} onChange={(v) => set({ income: v })} min={0} max={100_000} step={500} /></div>
      <div className="rounded-2xl border border-border p-4 sm:p-5"><Money title="החזרים חודשיים קיימים" hint={`הלוואות, ליסינג והתחייבויות קבועות אחרות${refi ? ", לא כולל המשכנתא" : ""}`} label="החזרים חודשיים קיימים" value={a.obligations} onChange={(v) => set({ obligations: v })} min={0} max={30_000} step={100} /></div>
      <IncomeRoom income={a.income} obligations={a.obligations} />
    </div> },
    balance: { title: "מה יתרת המשכנתא?", body: <Money label="יתרת המשכנתא" value={a.balance} onChange={(v) => set({ balance: v })} min={50_000} max={5_000_000} step={10_000} /> },
    currentPayment: { title: "מה ההחזר החודשי היום?", body: <Money label="החזר חודשי נוכחי" value={a.currentPayment} onChange={(v) => set({ currentPayment: v })} min={500} max={40_000} step={100} /> },
    yearsLeft: { title: "כמה שנים נותרו?", body: <Money label="שנים שנותרו" suffix="שנים" value={a.yearsLeft} onChange={(v) => set({ yearsLeft: Math.min(30, v) })} min={1} max={30} step={1} /> },
  };
  const autoCards = ["goal", "timing", "propertyType"].includes(key);
  const extras = a.value * EXTRA_COSTS_RATE;
  const ltv = a.value > 0 ? (loan / a.value) * 100 : 0;

  return (
    <div className="container py-8 md:py-14 max-w-2xl space-y-6 pb-28 md:pb-14">
      <header className="text-center space-y-2">
        <span className="inline-block px-3 py-1 rounded-full bg-success/15 text-foreground text-sm font-bold">חינם · בלי הרשמה</span>
        <h1 className="font-display text-3xl md:text-4xl font-bold text-foreground">בדיקת משכנתא מהירה</h1>
        {i === 0 && <p className="text-sm text-muted-foreground leading-relaxed max-w-xl mx-auto">הבדיקה חינם ואינה פותחת תיק. בסופה תראו מדדים ותמהילים לדוגמה, ורק אז תבחרו אם להמשיך לפתיחת תיק ומכרז בנקים, שירות בתשלום של 3,450 ₪.</p>}
      </header>
      <div className="space-y-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="התקדמות בבדיקה">
        <div className="flex justify-between text-xs text-muted-foreground"><span>שאלה {i + 1} מתוך {steps.length}</span><span className="font-bold text-foreground">{pct}%</span></div>
        <div className="relative h-2 rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all duration-300 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          <span className="absolute -top-3 w-8 h-8 -mr-4 rounded-full bg-card border-2 border-primary flex items-center justify-center transition-all duration-300 motion-reduce:transition-none" style={{ right: `${pct}%` }} aria-hidden="true"><Home size={14} className="text-primary" /></span>
        </div>
      </div>
      <section key={key} className={`bg-card border border-border rounded-2xl p-5 md:p-6 space-y-5 ${ANIM}`}>
        <h2 className="font-display text-2xl font-bold text-foreground">{q[key].title}</h2>
        {q[key].body}
        {derived && <p className="rounded-xl bg-primary/10 p-3 font-bold text-foreground" aria-live="polite">{derived}</p>}
        <button type="button" className="text-sm text-primary underline" aria-expanded={why} onClick={() => setWhy((w) => !w)}>למה אנחנו שואלים?</button>
        {why && <p className="text-sm text-muted-foreground">{WHY[key]}</p>}
        {last && <p className="text-sm text-muted-foreground">התוצאה תוצג מיד, בלי שם וטלפון. שום דבר לא נשמר אצלנו, אלא אם תבחרו לשמור אותה אחר כך.</p>}
        {err && <p role="alert" className="text-sm text-destructive">{err}</p>}
        <div className="fixed md:static bottom-0 inset-x-0 z-30 flex justify-between gap-2 bg-background/95 md:bg-transparent border-t md:border-0 border-border p-3 md:p-0">
          <Button variant="ghost" disabled={i === 0} onClick={back}><ChevronRight size={16} /> חזרה</Button>
          {last ? <Button variant="cta" onClick={showResult}>הצג לי את התוצאה</Button>
            : !autoCards && <Button variant="cta" onClick={next} className="flex-1 md:flex-none">המשך</Button>}
        </div>
        {i === 0 && <p className="text-xs text-muted-foreground">הנתונים יישמרו רק לאחר אישורכם, לצורך הבדיקה ופנייה בנוגע אליה, בהתאם ל<Link to="/privacy" className="underline">מדיניות הפרטיות</Link>.</p>}
      </section>
      <p className="text-center text-sm text-muted-foreground">יש לכם דוח יתרות? <Link to="/balance-check" className="text-primary underline">בדיקה לפי דוח יתרות לסילוק</Link></p>

      <Dialog open={interim} onOpenChange={setInterim}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader><DialogTitle className="font-display text-right">התמונה שלכם עד עכשיו</DialogTitle><DialogDescription className="text-right">חלוקת מחיר הנכס לפי מה שמסרתם</DialogDescription></DialogHeader>
          <div className="flex flex-col items-center gap-4">
            <Donut parts={[{ label: "הון עצמי", value: a.equity, color: "stroke-success" }, { label: "משכנתא", value: loan, color: "stroke-navy" }, { label: "הוצאות נוספות", value: extras, color: "stroke-warning" }]} />
            <table className="w-full text-sm">
              <tbody>
                {[["bg-success", "הון עצמי", a.equity], ["bg-navy", "משכנתא", loan], ["bg-warning", "הוצאות נוספות (הערכה: כ-2%)", extras]].map(([c, l, v]) => (
                  <tr key={l as string} className="border-b border-border"><td className="py-2"><span className={`inline-block w-2.5 h-2.5 rounded-full ml-2 ${c}`} aria-hidden="true" />{l}</td><td className="py-2 text-left font-bold text-foreground">{nis(v as number)}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="w-full rounded-xl bg-muted/50 p-3 space-y-1">
              <p className="flex items-center justify-between font-bold text-foreground">אחוז מימון (LTV): {ltv.toFixed(0)}% <GradePill g={ltvGrade(ltv)} /></p>
              <p className="text-sm text-muted-foreground">{GRADE_LINE.ltv[ltvGrade(ltv)]}</p>
            </div>
            <Button variant="cta" className="w-full" onClick={() => { setInterim(false); advance(); }}>המשך</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

type SaveIntent = "save" | "email" | "case";
const INTENT_LABEL: Record<SaveIntent, string> = { save: "שמירת התוצאה", email: "קבלת התוצאה במייל", case: "המשך לפתיחת תיק" };

/** Contact details and consent, asked only when the visitor chooses to keep or use the result. */
function SaveContactForm({ intent, a, onSaved, onCancel }: { intent: SaveIntent; a: A; onSaved: (token: string, contact: { firstName: string; phone: string }) => void; onCancel: () => void }) {
  const [firstName, setFirstName] = useState(a.firstName || "");
  const [phone, setPhone] = useState(a.phone || "");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const invalid = quickCheckContactError({ firstName, phone, consent });
    if (invalid) return setError(invalid);
    setBusy(true); setError("");
    try {
      const token = await saveQuickCheckInquiry(a as unknown as Record<string, unknown>, { firstName, phone, consent });
      onSaved(token, { firstName: firstName.trim(), phone });
    } catch (err) {
      setError(err instanceof Error ? err.message : "לא הצלחנו לשמור את התוצאה כרגע.");
    } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-card p-4" aria-label={INTENT_LABEL[intent]}>
      <p className="font-bold text-foreground">{INTENT_LABEL[intent]}: למי לשמור את התוצאה?</p>
      <label className="block text-sm font-medium text-foreground">שם פרטי *<input aria-label="שם פרטי" autoComplete="given-name" className="mt-1 w-full h-11 rounded-lg border border-input bg-background px-3" value={firstName} maxLength={40} onChange={(e) => setFirstName(e.target.value)} /></label>
      <label className="block text-sm font-medium text-foreground">טלפון נייד *<input aria-label="טלפון נייד" type="tel" dir="ltr" autoComplete="tel" className="mt-1 w-full h-11 rounded-lg border border-input bg-background px-3" value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} /></label>
      <label className="flex items-start gap-3 cursor-pointer rounded-lg bg-muted/50 p-3">
        <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-1" aria-label="אישור שמירת הפרטים" />
        <span className="text-sm text-foreground">אני מאשר/ת ל-EASY MORTE לשמור את פרטי הקשר והנתונים שמסרתי כפנייה ראשונית וליצור איתי קשר בנוגע לבדיקה, בהתאם ל<Link to="/privacy" target="_blank" className="text-primary underline">מדיניות הפרטיות</Link>.</span>
      </label>
      <p className="text-xs text-muted-foreground">הבדיקה תישמר כפנייה ראשונית עם נתונים משוערים. זו אינה בקשת משכנתא מלאה.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="cta" className="flex-1" disabled={busy}>{busy ? "שומרים..." : "שמירה והמשך"}</Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>ביטול</Button>
      </div>
    </form>
  );
}

export function ResultView({ a: initialA, loan, years, refi, rates, updated, token: initialToken }: { a: A; loan: number; years: number; refi: boolean; rates: Rates; updated?: string; token: string | null }) {
  const navigate = useNavigate();
  const [a, setContact] = useState<A>(initialA);
  const [token, setToken] = useState<string | null>(initialToken);
  const [intent, setIntent] = useState<SaveIntent | null>(null);
  const [savedNote, setSavedNote] = useState("");
  // New mortgage: purchase costs and a target payment (unknown until entered, never assumed).
  const [costsIn, setCostsIn] = useState(""); const [targetIn, setTargetIn] = useState("");
  const num = (v: string) => { const n = parseAmount(v); return n !== null && n > 0 ? n : null; };
  const purchaseCosts = num(costsIn), targetPayment = num(targetIn);
  const needs = useMemo(() => (refi ? null : newMortgageNeeds({ price: a.value, equity: a.equity, purchaseCosts, purpose: a.goal === "upgrade" ? "upgrade" : "single", netIncome: a.income || null, obligations: a.obligations, targetPayment, years })), [refi, a.value, a.equity, a.goal, a.income, a.obligations, purchaseCosts, targetPayment, years]);
  const loanUsed = needs ? needs.loan : loan;
  const mixes: Mix[] = useMemo(() => buildMixes(loanUsed, years, rates), [loanUsed, years, rates]);
  const ltv = !refi && a.value > 0 ? (loanUsed / a.value) * 100 : null;
  const balanced = mixes.find((m) => m.risk === "בינוני") ?? mixes[0];
  const basePay = balanced?.monthly ?? 0;
  const missing = useMemo(() => missingRates(["prime", "fixed_not_linked", "fixed_linked", "variable_5"], rates), [rates]);
  const dti = a.income > 0 && balanced ? ((basePay + a.obligations) / a.income) * 100 : null;
  const [detail, setDetail] = useState<Mix | null>(null);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [mkt, setMkt] = useState(false); const [mail, setMail] = useState(""); const [sending, setSending] = useState(false);
  useEffect(() => { document.title = "התוצאה שלכם | EASY MORTE"; }, []);
  useEffect(() => {
    let cancelled = false;
    supabase.auth?.getUser?.().then(({ data }) => {
      if (cancelled) return;
      const u = data?.user;
      setAccountEmail(u?.email_confirmed_at && u.email ? u.email : null);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const caseHrefFor = (t: string) => (accountEmail ? quickCheckCasePath(t) : `/auth?next=${encodeURIComponent(quickCheckCasePath(t))}`);
  const caseStartHref = token ? caseHrefFor(token) : "";

  const sendMail = async (useToken: string | null = token) => {
    if (sending || !useToken) return;
    if (!accountEmail) return setMail("לשליחת התוצאה למייל יש להתחבר תחילה כדי לאמת את כתובת המייל.");
    setSending(true);
    setMail("שולח...");
    try {
      if (mkt) await supabase.rpc("record_session_consent" as never, { _token: useToken, _type: "marketing", _version: CONSENT_VERSIONS.marketing, _ua: navigator.userAgent } as never);
      const { data, error } = await supabase.functions.invoke("send-quick-result", { body: { token: useToken } });
      if (error || !data?.ok) return setMail(quickResultMailMessage(error ? await readFunctionError(error) : {}));
      setMail("התוצאה נשלחה למייל");
    } catch {
      setMail(quickResultMailMessage({}));
    } finally {
      setSending(false);
    }
  };

  const keepResultsForCase = () => {
    try {
      const prev = JSON.parse(localStorage.getItem(STORE) || "{}");
      localStorage.setItem(STORE, JSON.stringify({ ...prev, answers: { ...a, purchaseCosts, targetPayment }, ltv, dti, mixes: mixes.map((m) => ({ name: m.name, risk: m.risk, monthly: Math.round(m.monthly), total: Math.round(m.total), tracks: m.tracks })) }));
    } catch { /* ignore */ }
  };

  /** After the visitor saved with contact details and consent, carry out what they chose. */
  const afterSave = (t: string, contact: { firstName: string; phone: string }) => {
    const chosen = intent;
    setToken(t);
    setContact((s) => ({ ...s, ...contact }));
    setIntent(null);
    if (chosen === "save") setSavedNote("התוצאה נשמרה. אפשר לשלוח אותה למייל או להמשיך לפתיחת תיק בכל שלב.");
    if (chosen === "email") {
      if (accountEmail) void sendMail(t);
      else { keepResultsForCase(); navigate("/auth?next=/mortgage-check?restore=1"); }
    }
    if (chosen === "case") { keepResultsForCase(); navigate(caseHrefFor(t)); }
  };

  const Metric =({ title, value, g, line, empty }: { title: string; value: number | null; g?: Grade; line?: string; empty: string }) => (
    <div className="bg-card border border-border rounded-2xl p-5 space-y-2">
      <p className="text-sm text-muted-foreground">{title}</p>
      {value === null || !g ? <p className="font-bold text-foreground">{empty}</p> : <>
        <div className="flex items-center gap-3"><span className="font-display text-4xl font-black text-foreground">{value.toFixed(0)}%</span><GradePill g={g} /></div>
        <p className="text-sm text-muted-foreground">{line}</p></>}
    </div>
  );

  return (
    <div className={`container py-10 md:py-14 max-w-5xl space-y-8 pb-28 md:pb-14 ${ANIM}`}>
      <h1 className="font-display text-3xl md:text-4xl font-bold text-foreground text-center">{a.firstName.trim() ? `${a.firstName.trim()}, זו התוצאה שלך` : "התוצאה שלכם"}</h1>
      {savedNote && <p role="status" className="rounded-xl bg-success/10 p-3 text-sm font-bold text-foreground">{savedNote}</p>}
      {!token ? (
      <section aria-label="מה עושים עם התוצאות" className="grid md:grid-cols-2 gap-6 md:gap-8 border-y border-primary/25 bg-primary/5 py-6 px-4 md:px-6">
        <div className="space-y-3">
          <h2 className="font-display text-xl font-bold text-foreground">מה תרצו לעשות עם התוצאה?</h2>
          <p className="text-sm text-muted-foreground">התוצאה מוצגת רק כאן ולא נשמרה אצלנו. כדי לשמור אותה, לקבל אותה במייל או להמשיך לפתיחת תיק, נבקש שם וטלפון.</p>
          {intent ? <SaveContactForm intent={intent} a={a} onSaved={afterSave} onCancel={() => setIntent(null)} /> : (
            <div className="grid gap-2">
              {(["case", "email", "save"] as SaveIntent[]).map((k) => (
                <Button key={k} type="button" variant={k === "case" ? "cta" : "outline"} className="w-full" onClick={() => setIntent(k)}>{INTENT_LABEL[k]}</Button>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-3 border-t md:border-t-0 md:border-r border-primary/20 pt-5 md:pt-0 md:pr-8">
          <h2 className="font-display text-xl font-bold text-foreground">אל תישארו עם המספרים לבד.</h2>
          <Button asChild variant="outline" size="lg" className="w-full h-auto min-h-14 rounded-xl whitespace-normal"><a href="tel:0559961997"><Phone className="!h-5 !w-5 shrink-0" aria-hidden="true" />דברו עם יועץ עכשיו</a></Button>
          <p className="text-center text-xs text-muted-foreground">שיחה עם צוות EASY MORTE · <span dir="ltr">055-996-1997</span></p>
          <p className="text-xs leading-relaxed text-muted-foreground">שיפור התמהיל או חיסכון אינם מובטחים. השירות בתשלום: 3,450 ₪ כולל מע״מ. {CHECK_DATA_CARRIES}</p>
        </div>
      </section>
      ) : (
      <section aria-label="מה עושים עם התוצאות" className="grid md:grid-cols-2 gap-6 md:gap-8 border-y border-primary/25 bg-primary/5 py-6 px-4 md:px-6">
        <div className="space-y-3">
          <h2 className="font-display text-xl font-bold text-foreground">{accountEmail ? "התוצאות אצלכם במייל. בלי לפתוח תיק." : "התוצאות יישלחו למייל אחרי התחברות"}</h2>
          {accountEmail ? (
            <>
              <p className="text-sm text-muted-foreground">נשלח את המדדים והתמהילים לכתובת המייל המאומתת של החשבון, בלי לפתוח תיק ובלי להתקדם בתהליך.</p>
              <form onSubmit={(e) => { e.preventDefault(); void sendMail(token); }} className="space-y-3">
                <p className="text-sm text-foreground">יישלח אל: <strong dir="ltr">{accountEmail}</strong></p>
                <Button type="submit" variant="cta" disabled={sending} className="w-full"><Mail aria-hidden="true" />{sending ? "שולחים את התוצאות..." : "שלחו לי את התוצאות למייל"}</Button>
                <label className="flex items-start gap-2 text-xs text-muted-foreground"><Checkbox checked={mkt} disabled={sending} onCheckedChange={(v) => setMkt(v === true)} className="mt-0.5" />אשמח לקבל עדכונים ותוכן שיווקי (לא חובה)</label>
                {mail && <p className="text-sm text-foreground" role="status" aria-live="polite">{mail}</p>}
              </form>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">כדי לשמור על אבטחת המייל ולוודא שהתוצאות נשלחות רק אליכם, יש להתחבר ולאמת כתובת מייל. אין חובה לפתוח תיק.</p>
              <Button asChild variant="cta" className="w-full">
                <Link to="/auth?next=/mortgage-check?restore=1" onClick={keepResultsForCase}><Mail aria-hidden="true" />התחברו לשליחת התוצאות למייל</Link>
              </Button>
            </>
          )}
        </div>
        <div className="space-y-5 border-t md:border-t-0 md:border-r border-primary/20 pt-5 md:pt-0 md:pr-8">
          <div className="space-y-2">
            <p className="text-sm font-bold text-primary">מהבדיקה לצעד הבא</p>
            <h2 className="font-display text-2xl md:text-3xl font-bold leading-tight text-foreground">אל תישארו עם המספרים לבד.</h2>
            <p className="text-sm leading-relaxed text-foreground">דברו עם יועץ משכנתא על התוצאה שלכם, או פתחו תיק כדי שנבחן את האפשרויות ונשווה עבורכם הצעות מהבנקים.</p>
          </div>
          <div className="space-y-3">
            <Button asChild variant="cta" size="lg" className="w-full h-auto min-h-16 rounded-xl whitespace-normal text-center text-xl shadow-lg"><a href="tel:0559961997"><Phone className="!h-5 !w-5 shrink-0" aria-hidden="true" />דברו עם יועץ עכשיו</a></Button>
            <p className="text-center text-xs text-muted-foreground">שיחה עם צוות EASY MORTE · <span dir="ltr">055-996-1997</span></p>
            <Button asChild variant="outline" size="lg" className="w-full h-auto min-h-16 rounded-xl border-primary/50 bg-card whitespace-normal text-center text-lg text-foreground hover:bg-primary/10"><Link to={caseStartHref} onClick={keepResultsForCase}><span className="flex flex-col gap-1 py-1"><span className="font-bold">בואו נתקדם למשכנתא שלכם</span><span className="text-xs font-normal text-muted-foreground">פותחים תיק ומתחילים מכרז בנקים</span></span><ArrowLeft className="shrink-0" aria-hidden="true" /></Link></Button>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">שיפור התמהיל או חיסכון אינם מובטחים. התנאים תלויים בנתוני התיק ובהצעות הבנקים. השירות בתשלום: 3,450 ₪ כולל מע״מ. {CHECK_DATA_CARRIES}</p>
        </div>
      </section>
      )}
      <div className="grid md:grid-cols-2 gap-4">
        <Metric title="אחוז מימון (LTV)" value={ltv} g={ltv !== null ? ltvGrade(ltv) : undefined} line={ltv !== null ? GRADE_LINE.ltv[ltvGrade(ltv)] : ""} empty="לא חושב במחזור ללא שווי נכס" />
        <Metric title="יחס החזר להכנסה (DTI)" value={dti} g={dti !== null ? dtiGrade(dti) : undefined} line={dti !== null ? GRADE_LINE.dti[dtiGrade(dti)] : ""} empty={a.income > 0 ? "חסרים נתוני ריבית לחישוב" : "נדרשת הכנסה לחישוב"} />
      </div>
      {!refi && ltv !== null && a.goal === "upgrade" && ltv > LTV_CAP.upgrade * 100 && <p className="rounded-xl bg-muted p-4 text-sm text-foreground">במשפרי דיור תקרת המימון של בנק ישראל היא {LTV_CAP.upgrade * 100}% כל עוד הדירה הקיימת לא נמכרה. בנתונים שהזנתם המימון גבוה יותר, ונבדוק יחד את המשמעות.</p>}
      {refi && <p className="text-sm text-foreground">ההחזר החודשי היום: {nis(a.currentPayment)}. התמהילים למטה הם תרחישים לדוגמה, לפני עמלות פירעון ועלויות מעבר, ולא הוכחה שמחזור משתלם.</p>}
      {!refi && needs && (
        <section className="bg-card border border-border rounded-2xl p-5 space-y-3" aria-labelledby="fit-title">
          <h2 id="fit-title" className="font-display font-bold text-lg text-foreground">התאמה אישית: יעד החזר ועלויות רכישה</h2>
          <div className="grid md:grid-cols-2 gap-3">
            <label className="text-sm text-muted-foreground">החזר חודשי שנוח לכם (₪)
              <input inputMode="numeric" className="mt-1 w-full h-10 rounded-lg border border-input bg-background px-3 text-foreground" value={targetIn} onChange={(e) => setTargetIn(e.target.value)} placeholder="לא חובה" /></label>
            <label className="text-sm text-muted-foreground">עלויות רכישה מתוך ההון העצמי (₪): מס רכישה, עו״ד, תיווך, שמאות
              <input inputMode="numeric" className="mt-1 w-full h-10 rounded-lg border border-input bg-background px-3 text-foreground" value={costsIn} onChange={(e) => setCostsIn(e.target.value)} placeholder="לא ידוע" /></label>
          </div>
          <p className="text-sm text-foreground">סכום המימון בחישוב: <strong>{nis(needs.loan)}</strong>{needs.costsIncluded ? ` (כולל ${nis(purchaseCosts!)} עלויות רכישה שיוצאות מההון העצמי)` : ""}</p>
          {!needs.costsIncluded && <p className="text-xs text-muted-foreground">עלויות הרכישה עוד לא ידועות ולא נכללו. אם הן משולמות מההון העצמי, סכום המימון הנדרש יהיה גבוה יותר.</p>}
          {needs.overLtv && <p className="text-sm text-foreground">אחוז המימון ({Math.round((needs.ltv ?? 0) * 100)}%) מעל התקרה לסוג העסקה ({Math.round(needs.ltvCap * 100)}%). במצב כזה הבנק לא יאשר את כל הסכום, ונבדוק יחד איך לסגור את הפער.</p>}
        </section>
      )}
      <div className="flex md:grid md:grid-cols-3 gap-4 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0 pb-2">
        {mixes.map((m) => (
          <article key={m.name} className="snap-center shrink-0 w-[80%] md:w-auto bg-card border border-border rounded-2xl overflow-hidden flex flex-col">
            <div className={`h-2 ${RISK_BAR[m.risk]}`} aria-hidden="true" />
            <div className="p-5 space-y-3 flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2"><h2 className="font-display font-bold text-lg text-foreground">{m.name}</h2><span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold text-foreground">{EXPOSURE_TEXT[m.risk]}</span></div>
              <div><p className="text-xs text-muted-foreground">החזר חודשי משוער</p><p className="font-display text-3xl font-black text-foreground">{nis(m.monthly)}</p></div>
              <p className="text-sm text-muted-foreground">החזר כולל משוער: <strong className="text-foreground">{nis(m.total)}</strong></p>
              <p className="text-sm text-muted-foreground">בתרחיש לחץ (ריבית משתנה {"\u2066"}+{STRESS_RATE_POINTS}{"\u2069"} נקודות, מדד {"\u2066"}+{STRESS_CPI_POINTS}{"\u2069"}): עד <strong className="text-foreground">{nis(m.stressMonthly)}</strong> בחודש בחמש השנים הראשונות</p>
              {a.income > 0 && (() => { const b = dtiBand((m.stressMonthly + a.obligations) / a.income); return b ? <p className="text-xs text-muted-foreground">ביחס להכנסה בתרחיש הלחץ: {b.short}</p> : null; })()}
              {targetPayment !== null && <p className="text-xs font-bold text-foreground">{m.stressMonthly <= targetPayment ? "בתוך היעד שלכם גם בתרחיש הלחץ" : m.monthly <= targetPayment ? "בתוך היעד היום, אבל חורג ממנו בתרחיש הלחץ" : "מעל היעד שלכם כבר היום"}</p>}
              <Button variant="outline" className="mt-auto" onClick={() => setDetail(m)}>לפירוט התמהיל</Button>
            </div>
          </article>
        ))}
      </div>
      {!mixes.length && <p className="rounded-xl bg-muted p-4 text-sm text-foreground">אין לנו כרגע את כל נתוני הריבית הדרושים כדי להציג תמהילים לדוגמה{missing.length ? ` (חסר: ${missing.join(", ")})` : ""}. לא נציג חישוב עם ריבית חסרה. אפשר להמשיך לבדיקה מלאה ללא עלות.</p>}
      {mixes.length > 0 && missing.length > 0 && <p className="text-xs text-muted-foreground">חלק מהתמהילים לא מוצגים כי חסר נתון: {missing.join(", ")}.</p>}
      <p className="text-xs text-muted-foreground">תרחישים לדוגמה לפי ריביות ממוצעות שמפורסמות על ידי בנק ישראל{updated ? ` (עודכן ${new Date(updated).toLocaleDateString("he-IL")})` : ""}, ולא הצעה אישית. רמת החשיפה נקבעת לפי הרכב התמהיל: חלק המסלולים בריבית משתנה וחלק המסלולים הצמודים למדד, ולא לפי המחיר. בתמהיל עם מסלול צמוד ההחזר הכולל כולל הנחת מדד קבועה. התנאים הסופיים נקבעים על ידי הבנק.</p>

      <section className="bg-navy text-primary-foreground rounded-2xl p-6 md:p-8 space-y-4">
        <h2 className="font-display text-2xl font-bold">רוצים לבדוק אם אפשר לקבל תנאים טובים יותר?</h2>
        <p>פותחים תיק בתהליך קצר, ואנחנו מנהלים עבורכם מכרז בנקים ומשווים את ההצעות.</p>
        <ul className="space-y-2">
          {["בלי לרוץ בין סניפים", "בלי טלפונים", "מכרז מול כמה בנקים במקביל", "יועצת מקצועית מלווה עד החתימה"].map((x) => <li key={x} className="flex gap-2"><Check size={18} className="text-success shrink-0" aria-hidden="true" />{x}</li>)}
        </ul>
        <p className="text-lg font-bold">₪3,450 כולל מע"מ · עד 4 תשלומים</p>
      </section>

      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent dir="rtl" className="max-w-lg">
          {detail && <>
            <DialogHeader><DialogTitle className="font-display text-right">{detail.name} · {EXPOSURE_TEXT[detail.risk]}</DialogTitle><DialogDescription className="text-right">החזר חודשי משוער {nis(detail.monthly)} · החזר כולל {nis(detail.total)}</DialogDescription></DialogHeader>
            <Tabs defaultValue="tracks" dir="rtl">
              <TabsList className="w-full"><TabsTrigger value="tracks" className="flex-1">מסלולים</TabsTrigger><TabsTrigger value="pc" className="flex-1">יתרונות וחסרונות</TabsTrigger></TabsList>
              <TabsContent value="tracks">
                <table className="w-full text-sm">
                  <thead><tr className="text-muted-foreground text-right"><th className="py-2 font-normal">מסלול</th><th className="font-normal">סכום</th><th className="font-normal">שנים</th><th className="font-normal">ריבית</th></tr></thead>
                  <tbody>{detail.tracks.map((t) => (
                    <tr key={t.key} className="border-t border-border text-foreground">
                      <td className="py-2"><span className={`inline-block w-2.5 h-2.5 rounded-full ml-2 ${TRACK_DOT[t.key]}`} aria-hidden="true" />{TRACK_LABEL[t.key]} <span className="text-muted-foreground">({Math.round((t.amount / loan) * 100)}%)</span></td>
                      <td>{nis(t.amount)}</td><td>{t.years}</td><td dir="ltr" className="text-right">{t.rate.toFixed(2)}%</td>
                    </tr>))}</tbody>
                </table>
              </TabsContent>
              <TabsContent value="pc">
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div><h3 className="font-bold text-foreground mb-2">יתרונות</h3><ul className="space-y-1.5">{PROS_CONS[detail.risk].pros.map((p) => <li key={p} className="flex gap-1.5 text-foreground"><Check size={16} className="text-success shrink-0" aria-hidden="true" />{p}</li>)}</ul></div>
                  <div><h3 className="font-bold text-foreground mb-2">חסרונות</h3><ul className="space-y-1.5 list-disc pr-4 text-foreground">{PROS_CONS[detail.risk].cons.map((p) => <li key={p}>{p}</li>)}</ul></div>
                </div>
              </TabsContent>
            </Tabs>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
