import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import type { CaseType } from "@/types/intake";
import { readEntryAttribution, withEntryAttribution } from "@/lib/entryAttribution";
import { toLocalIsraeliMobile } from "@/lib/quickCheckContact";
import { trackOnce } from "@/lib/analytics";

export function useIntakeForm(caseType: CaseType, existingCaseId?: string | null, allowCachedPrefill = true, createNew = false) {
  const [caseId, setCaseId] = useState<string | null>(null);
  const [currentStep, setCurrentStep] = useState(0);
  const [intakeData, setIntakeData] = useState<Record<string, any>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [staffMode, setStaffMode] = useState(false);
  const intakeRef = useRef(intakeData); intakeRef.current = intakeData;
  const stepRef = useRef(currentStep); stepRef.current = currentStep;

  // Create or load case
  useEffect(() => {
    let cancelled = false;
    const initCase = async () => {
      setLoading(true);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;

        // A specific case is resumed. A new row is inserted only after an explicit confirmed request.
        let existing: any = null;
        let staff = false;
        if (existingCaseId) {
          const { data: admin, error: adminError } = await supabase.rpc("is_admin");
          if (adminError) throw adminError;
          staff = admin === true;
          if (!cancelled) setStaffMode(staff);
          let query = supabase
            .from("cases")
            .select("*")
            .eq("id", existingCaseId);
          if (!staff) query = query.eq("user_id", user.id);
          const { data, error } = await query.maybeSingle();
          if (error) throw error;
          existing = data;
          if (!existing) {
            toast({ title: "התיק לא נמצא", description: "לא נפתח תיק חדש. אפשר לבחור תיק חדש מהאזור האישי.", variant: "destructive" });
            return;
          }
        } else if (!createNew) {
          return;
        }

        const prefill = quizToIntake(allowCachedPrefill && !staff);
        if (existing) {
          if (cancelled) return;
          setCaseId(existing.id);
          setCurrentStep(existing.current_step || 0);
          const cur = (existing.intake_data as Record<string, any>) || {};
          const merged = mergePrefill(prefill, cur);
          // Which public page brought the client (#33 measurement); only added once
          const withEntry = withEntryAttribution(merged, readEntryAttribution());
          const finalData = withEntry ?? merged;
          setIntakeData(finalData);
          if (Object.keys(prefill).length || withEntry) {
            await supabase.rpc("update_case_safe", { _case_id: existing.id, _intake_data: finalData });
          }
          if (Object.keys(prefill).length) {
            localStorage.removeItem("easymort_quiz"); localStorage.removeItem("easymort_quick_check"); localStorage.removeItem("easymort_balance_check");
          }
        } else {
          const { data: newCase, error } = await supabase
            .from("cases")
            .insert({
              user_id: user.id,
              case_type: caseType,
              status: "Draft",
            })
            .select()
            .single();

          if (error) throw error;
          if (cancelled) return;
          setCaseId(newCase.id);
          const initial = withEntryAttribution(prefill, readEntryAttribution()) ?? prefill;
          if (Object.keys(initial).length) {
            setIntakeData(initial);
            await supabase.rpc("update_case_safe", { _case_id: newCase.id, _intake_data: initial });
          }
          if (Object.keys(prefill).length) {
            localStorage.removeItem("easymort_quiz"); localStorage.removeItem("easymort_quick_check"); localStorage.removeItem("easymort_balance_check");
          }
          
          trackOnce("case_opened", newCase.id, { case_type: caseType });
          // Fire webhook
          await fireWebhook("case_created", newCase.id, { case_type: caseType });
          supabase.functions.invoke("case-email", { body: { case_id: newCase.id, event: "case_opened" } }).catch(console.error);
        }
      } catch (error: any) {
        console.error("Error initializing case:", error);
        toast({ title: "שגיאה", description: "לא ניתן לפתוח תיק", variant: "destructive" });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    initCase();
    return () => { cancelled = true; };
  }, [caseType, existingCaseId, allowCachedPrefill, createNew]);

  // Auto-save draft (persists the step too, so the client can resume exactly where they stopped)
  const savePatch = useCallback(async (patch: Record<string, any>, step?: number) => {
    if (!caseId) return false;
    setSaving(true);
    const updatedData = { ...intakeRef.current, ...patch };
    intakeRef.current = updatedData;
    setIntakeData(updatedData);
    try {
      const { error } = await supabase.rpc("update_case_safe", {
        _case_id: caseId,
        _intake_data: updatedData,
        _current_step: step ?? currentStep,
      });
      if (error) throw error;
      return true;
    } catch (error: any) {
      console.error("Error saving draft:", error);
      toast({
        title: "השמירה נכשלה",
        description: "בדוק את החיבור לאינטרנט ונסה שוב. הנתונים שמילאת עדיין מוצגים במסך.",
        variant: "destructive",
      });
      return false;
    } finally {
      setSaving(false);
    }
  }, [caseId, intakeData, currentStep]);

  const saveDraft = useCallback(
    (stepKey: string, stepData: any, step?: number) => savePatch({ [stepKey]: stepData }, step),
    [savePatch]
  );


  // Silent save while typing: no emails, no new case, and the step index is stored with the partial answers.
  const autosaveStep = useCallback(async (stepKey: string, stepData: any) => {
    if (!caseId) return;
    const saved = stepKey === "personal" ? normalizePersonalPhones(stepData) : stepData;
    const updated = { ...intakeRef.current, [stepKey]: saved };
    intakeRef.current = updated;
    setIntakeData(updated);
    const { error } = await supabase.rpc("update_case_safe", {
      _case_id: caseId,
      _intake_data: updated,
      _current_step: stepRef.current,
    });
    if (error) console.error("Autosave failed:", error);
    else if (stepKey === "personal") void rememberProfilePhone(saved?.borrower1?.phone);
  }, [caseId]);

  // Navigate steps
  // Every move between steps is stored, so returning later opens exactly the step the client left.
  const rememberStep = (step: number) => {
    if (!caseId) return;
    supabase.rpc("update_case_safe", { _case_id: caseId, _current_step: step }).then(({ error }) => {
      if (error) console.error("Could not save the current step:", error);
    });
  };
  const goToStep = (step: number) => { setCurrentStep(step); rememberStep(step); };
  
  const nextStep = async (stepKey: string, stepData: any) => {
    const next = currentStep + 1;
    const saved = stepKey === "personal" ? normalizePersonalPhones(stepData) : stepData;
    const ok = await saveDraft(stepKey, saved, next);
    if (ok && stepKey === "personal") rememberProfilePhone(saved?.borrower1?.phone);
    if (!ok) return;

    // Keep refinance tracks in a normalized table as well as intake_data.
    // This powers analytics, bank-tender comparisons and future learning from actual outcomes.
    if (stepKey === "current_mortgage" && caseId && Array.isArray(stepData?.tracks)) {
      try {
        await supabase.from("case_tracks").delete().eq("case_id", caseId);
        const rows = stepData.tracks
          .filter((t: any) => Number(t.principalBalance) > 0)
          .map((t: any) => ({
            case_id: caseId,
            track_type: t.trackType,
            principal_balance: Number(t.principalBalance) || 0,
            interest_rate: Number(t.interestRate) || 0,
            remaining_years: Number(t.remainingYears) || 0,
            is_indexed: t.isIndexed === "yes",
            exit_date: t.exitDate || null,
            exit_penalty: Number(t.exitPenalty) || 0,
          }));
        if (rows.length) {
          const { error: tracksError } = await supabase.from("case_tracks").insert(rows);
          if (tracksError) throw tracksError;
        }
      } catch (tracksError) {
        console.error("Could not sync refinance tracks:", tracksError);
        toast({
          title: "פרטי המשכנתא נשמרו",
          description: "חלק מנתוני המסלולים ייבדקו שוב מהדוח שתעלה בהמשך.",
        });
      }
    }

    fireWebhook("intake_step_completed", caseId!, { step: stepKey }).catch(console.error);
    setCurrentStep(next);
  };

  const prevStep = () => goToStep(Math.max(0, currentStep - 1));


  // Submit case
  const submitCase = async (goal: string): Promise<boolean> => {
    if (!caseId) return false;
    setLoading(true);
    try {
      await supabase.rpc("update_case_safe", { _case_id: caseId, _intake_data: intakeData });
      const { error: submitErr } = await supabase.rpc("submit_case_safe" as any, { _case_id: caseId, _goal: goal });
      if (submitErr) throw submitErr;
      supabase.functions.invoke("case-email", { body: { case_id: caseId, event: "intake_complete" } }).catch(console.error);
      supabase.functions.invoke("generate-financial-score", { body: { case_id: caseId } }).catch(console.error);
      // Side notifications must never block the client
      Promise.allSettled([
        fireWebhook("case_submitted", caseId, {}),
        fireWebhook("lead_created", caseId, {
          property_area: intakeData.property?.area || intakeData.property_area || "",
          purpose: goal || caseType,
          income_range: intakeData.income?.monthly_income || intakeData.monthly_income || "",
        }),
        supabase.functions.invoke("notify-on-intake-complete", { body: { case_id: caseId } }),
      ]).catch(console.error);
      toast({ title: "התיק הוגש בהצלחה!" });
      return true;
    } catch (error: any) {
      console.error("Error submitting case:", error);
      toast({ title: "שגיאה בהגשה", description: error?.message || "נסה שוב בעוד רגע.", variant: "destructive" });
      return false;
    } finally {
      setLoading(false);
    }
  };

  return {
    staffMode,
    caseId,
    currentStep,
    intakeData,
    loading,
    saving,
    goToStep,
    nextStep,
    prevStep,
    saveDraft,
    savePatch,
    autosaveStep,

    submitCase,
  };
}

export function normalizePersonalPhones(data: any) {
  if (!data || typeof data !== "object") return data;
  const fix = (borrower: any) => {
    if (!borrower || typeof borrower !== "object" || typeof borrower.phone !== "string") return borrower;
    const local = toLocalIsraeliMobile(borrower.phone);
    return local ? { ...borrower, phone: local } : borrower;
  };
  return { ...data, borrower1: fix(data.borrower1), borrower2: fix(data.borrower2) };
}

export function rememberProfilePhone(phone: unknown) {
  const local = typeof phone === "string" ? toLocalIsraeliMobile(phone) : null;
  if (!local) return;
  supabase.auth.getUser().then(({ data }) => {
    if (!data.user) return;
    supabase.from("profiles").update({ phone: local }).eq("user_id", data.user.id).then(() => undefined, () => undefined);
  }).catch(() => undefined);
}

async function fireWebhook(eventName: string, caseId: string, payload: Record<string, any>) {
  try {
    await supabase.functions.invoke("webhook-handler", {
      body: { event_name: eventName, case_id: caseId, payload },
    });
  } catch (error) {
    console.error("Webhook fire error:", error);
  }
}

// Map the homepage quick questionnaire into intake sections so the user doesn't retype it
/** Prefill for a new case from the quick check / quiz, plus a saved balance check (#52), if any. */
// Quick check property type -> intake transaction type. A private house is not guessed: it can be new or second hand.
const QUICK_CHECK_TRANSACTION: Record<string, string> = { apartment: "second_hand", new_build: "new_build" };

// Whole snapshots of a check: the newest check replaces the stored one instead of being merged into it.
const SNAPSHOT_KEYS = new Set(["quick_check", "quiz_answers", "balance_check"]);
const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (typeof v === "number" && Number.isNaN(v)) || (Array.isArray(v) && v.length === 0);
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Merge answers carried from a check into a case that already has saved data. A value the client saved in the case
 * always wins; a field the case holds only as empty (an untouched, autosaved field) is filled from the check.
 */
export function mergePrefill(prefill: Record<string, any>, saved: Record<string, any>): Record<string, any> {
  const fill = (from: Record<string, any>, into: Record<string, any>): Record<string, any> => {
    const out = { ...into };
    for (const [k, v] of Object.entries(from)) {
      if (isObj(v) && isObj(out[k])) out[k] = fill(v, out[k]);
      else if (isEmpty(out[k])) out[k] = v;
    }
    return out;
  };
  const out: Record<string, any> = { ...saved };
  for (const [k, v] of Object.entries(prefill)) {
    out[k] = SNAPSHOT_KEYS.has(k) || !isObj(v) || !isObj(saved[k]) ? (SNAPSHOT_KEYS.has(k) || isEmpty(saved[k]) ? v : saved[k]) : fill(v, saved[k]);
  }
  return out;
}

export function quizToIntake(allowCachedPrefill = true): ReturnType<typeof quizAnswersToIntake> {
  if (!allowCachedPrefill) return {};
  const out = quizAnswersToIntake();
  let bc: { id?: unknown; analysis_id?: unknown; report_status?: unknown; goal?: unknown; tracks?: unknown; saved_at?: unknown } | null = null;
  try { bc = JSON.parse(localStorage.getItem("easymort_balance_check") || "null"); } catch { /* ignore */ }
  if (bc && typeof bc.id === "string" && Array.isArray(bc.tracks) && bc.tracks.length) {
    out.balance_check = { id: bc.id, analysis_id: typeof bc.analysis_id === "string" ? bc.analysis_id : null, report_status: typeof bc.report_status === "string" ? bc.report_status : null, goal: typeof bc.goal === "string" ? bc.goal.slice(0, 20) : null, tracks: bc.tracks.slice(0, 12), saved_at: typeof bc.saved_at === "string" ? bc.saved_at : null };
    const cm = balanceTracksToCurrentMortgage(bc.tracks.slice(0, 12));
    if (cm) out.current_mortgage = cm;
  }
  return out;
}

// Balance check track type -> intake track type. "unknown" is not guessed: the user picks it in the intake.
const BALANCE_TO_INTAKE_TRACK: Record<string, string> = { prime: "prime", fixed_nl: "fixed_nl", fixed_l: "fixed_l", var5: "variable_nl", var_l: "variable_l" };
const LINKED_INTAKE_TRACKS = new Set(["fixed_l", "variable_l"]);

/**
 * Prefill the intake "current mortgage" step from the tracks the user already entered in the balance check (#52),
 * so they are not typed twice. Only known values are filled; a missing value stays empty, never 0.
 * The total balance is filled only when every track's balance is known. The monthly payment and the bank are not
 * collected by the balance check, so they stay for the user to fill.
 */
export function balanceTracksToCurrentMortgage(tracks: unknown[]): Record<string, any> | null {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : undefined);
  const rows = tracks
    .filter((t): t is Record<string, unknown> => !!t && typeof t === "object")
    .map((t) => {
      const trackType = typeof t.type === "string" ? BALANCE_TO_INTAKE_TRACK[t.type] : undefined;
      return {
        trackType: trackType ?? "",
        principalBalance: num(t.balance),
        interestRate: num(t.rate),
        isIndexed: trackType ? (LINKED_INTAKE_TRACKS.has(trackType) ? "yes" : "no") : undefined,
        remainingYears: num(t.years),
      };
    })
    .filter((r) => r.trackType || r.principalBalance !== undefined || r.interestRate !== undefined || r.remainingYears !== undefined);
  if (!rows.length) return null;
  const balances = rows.map((r) => r.principalBalance);
  const years = rows.map((r) => r.remainingYears).filter((y): y is number => y !== undefined);
  const out: Record<string, any> = { tracks: rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined))) };
  if (balances.every((b) => b !== undefined)) out.totalBalance = balances.reduce((s, b) => s + (b as number), 0);
  if (years.length) out.remainingYears = Math.max(...years);
  return out;
}

function quizAnswersToIntake(): Record<string, any> {
  const clean = (o: Record<string, any>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));
  let qc: any = null;
  try { qc = JSON.parse(localStorage.getItem("easymort_quick_check") || "null"); } catch { /* ignore */ }
  if (qc?.answers) {
    const a = qc.answers; const refi = a.goal === "refi";
    const out: Record<string, any> = {};
    const b1 = clean({ firstName: a.firstName, phone: typeof a.phone === "string" ? a.phone.replace(/[\s()-]/g, "").replace(/^\+972/, "0") : undefined, email: a.email });
    const personal = clean({ borrowerCount: a.borrowers === "1" ? "1" : a.borrowers ? "2" : undefined });
    if (Object.keys(b1).length) personal.borrower1 = b1;
    if (Object.keys(personal).length) out.personal = personal;
    if (!refi) {
      const property = clean({ transactionType: QUICK_CHECK_TRANSACTION[a.propertyType], propertyCity: a.city === "unknown" ? undefined : a.city, purchasePrice: a.value || undefined, ownEquity: a.equity || undefined,
        requestedMortgage: a.value && a.equity ? a.value - a.equity : undefined });
      if (Object.keys(property).length) out.property = property;
      if (typeof a.equity === "number" && a.equity > 0) out.equity = { amount: a.equity };
      if (typeof property.requestedMortgage === "number" && property.requestedMortgage > 0) {
        out.mortgage_request = { requestedAmount: property.requestedMortgage };
      }
    }
    // The quick check asks for the household's estimated income. With one borrower it is that borrower's
    // income; with two it must not land in borrower 1's field, where borrower 2's income would be added to it.
    const income = clean({ monthlyNetIncome: a.borrowers === "1" ? a.income || undefined : undefined });
    if (Object.keys(income).length) out.income = income;
    // A target payment from the quick check prefills the same question in the liabilities step (asked once).
    if (typeof a.targetPayment === "number" && a.targetPayment > 0) out.liabilities = { maxDesiredPayment: a.targetPayment };
    out.quick_check = { answers: a, ltv: qc.ltv ?? null, dti: qc.dti ?? null, mixes: qc.mixes || [], saved_at: new Date().toISOString() };
    return out;
  }
  let q: any;
  try { q = JSON.parse(localStorage.getItem("easymort_quiz") || "null"); } catch { return {}; }
  if (!q) return {};
    const out: Record<string, any> = {};
  const personal = clean({ borrowerCount: q.co_borrower === true ? "2" : q.co_borrower === false ? "1" : undefined });
  if (Object.keys(personal).length) out.personal = personal;
  const property = clean({ propertyCity: q.property_area, purchasePrice: q.property_price, ownEquity: q.equity_amount,
    requestedMortgage: q.property_price && q.equity_amount ? q.property_price - q.equity_amount : undefined });
  if (Object.keys(property).length) out.property = property;
  if (typeof property.ownEquity === "number" && property.ownEquity > 0) out.equity = { amount: property.ownEquity };
  if (typeof property.requestedMortgage === "number" && property.requestedMortgage > 0) out.mortgage_request = { requestedAmount: property.requestedMortgage };
  const income = clean({ monthlyNetIncome: q.salary_net, b2MonthlyNetIncome: q.salary_net_2, businessField: q.business_field,
    annualIncome: q.annual_income_y1 });
  if (Object.keys(income).length) out.income = income;
  out.quiz_answers = q;
  return out;
}
