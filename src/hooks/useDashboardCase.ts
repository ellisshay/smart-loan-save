import { createContext, createElement, useContext, useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { isDocSettled } from "@/lib/docValidation";
import { IntakeAutosaveContext } from "@/components/intake/IntakeAutosave";
import { intakeResumePath, pickWaitingPaymentCase, type WaitingPaymentCase } from "@/lib/intakeEntry";
import { resolveOpenCaseRoute } from "@/lib/openCaseRoute";
import { normalizePersonalPhones, rememberProfilePhone } from "@/hooks/useIntakeForm";
import type { CaseStatus } from "@/types/admin";

function useDashboardCaseState() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const requestedCaseId = params.get("caseId");
  const [paymentChoices, setPaymentChoices] = useState<WaitingPaymentCase[] | null>(null);
  const [paymentCaseMissing, setPaymentCaseMissing] = useState(false);
  const [caseId, setCaseId] = useState<string | null>(null);
  const [caseType, setCaseType] = useState<"new" | "refi">("new");
  const [intakeData, setIntakeData] = useState<Record<string, any>>({});
  const [intakeComplete, setIntakeComplete] = useState(false);
  const [status, setStatus] = useState<CaseStatus>("Draft");
  const [paymentSucceeded, setPaymentSucceeded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [staffMode, setStaffMode] = useState(false);
  const [settledDocTypes, setSettledDocTypes] = useState<string[]>([]);
  const refreshDocuments = useCallback(async (id: string) => {
    const { data } = await supabase.from("case_documents").select("doc_type, ai_extracted_data").eq("case_id", id);
    if (data) setSettledDocTypes(data.filter(d => isDocSettled(d.ai_extracted_data)).map(d => d.doc_type));
  }, []);
  const intakeRef = useRef(intakeData); intakeRef.current = intakeData;

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        navigate(`/auth?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`);
        return;
      }

      setLoading(true);
      setPaymentChoices(null);
      setPaymentCaseMissing(false);
      // Staff completing a case by phone open it via ?caseId=; access is enforced by database rules.
      const { data: admin } = requestedCaseId ? await supabase.rpc("is_admin") : { data: false };
      setStaffMode(!!admin);
      const onPayment = location.pathname === "/dashboard/payment";
      const onOverview = location.pathname === "/dashboard";
      let targetCaseId = requestedCaseId;
      if (!requestedCaseId && !admin && !onPayment) {
        const route = await resolveOpenCaseRoute(user.id);
        if (route.kind === "create") {
          toast({ title: "אין תיק פעיל", description: "פתח תיק חדש כדי להתחיל", variant: "destructive" });
          navigate("/intake");
          setLoading(false);
          return;
        }
        if (onOverview) {
          navigate(route.kind === "dashboard" ? `/dashboard?caseId=${route.caseId}`
            : route.kind === "payment" ? `/dashboard/payment?caseId=${route.caseId}` : intakeResumePath(route), { replace: true });
          return;
        }
        targetCaseId = route.caseId;
      }
      if (onPayment && !requestedCaseId && !admin) {
        const { data: waiting } = await supabase
          .from("cases")
          .select("id, case_number, case_type")
          .eq("user_id", user.id)
          .eq("payment_succeeded", false)
          .in("status", ["Draft", "WaitingForPayment"])
          .or("status.eq.WaitingForPayment,intake_complete.eq.true")
          .order("updated_at", { ascending: false });
        const choice = pickWaitingPaymentCase((waiting || []) as WaitingPaymentCase[]);
        if (choice.kind === "many") {
          setPaymentChoices(choice.rows);
          setCaseId(null);
          setLoading(false);
          return;
        }
        if (choice.kind === "none") {
          setPaymentCaseMissing(true);
          setCaseId(null);
          setLoading(false);
          return;
        }
        navigate(`/dashboard/payment?caseId=${choice.caseId}`, { replace: true });
        return;
      }
      let query = supabase
        .from("cases")
        .select("id, case_type, intake_data, current_step, intake_complete, status, payment_succeeded, user_id");
      if (!admin) query = query.eq("user_id", user.id);
      if (targetCaseId) query = query.eq("id", targetCaseId);
      const { data } = await query.order("created_at", { ascending: false })
        .limit(1)
        .single();

      if (data) {
        setCaseId(data.id);
        refreshDocuments(data.id);
        setCaseType(data.case_type as "new" | "refi");
        setIntakeData((data.intake_data as Record<string, any>) || {});
        setIntakeComplete(!!data.intake_complete);
        setStatus(data.status);
        setPaymentSucceeded(data.payment_succeeded);
      } else {
        toast({ title: "אין תיק פעיל", description: "פתח תיק חדש כדי להתחיל", variant: "destructive" });
        navigate("/intake");
      }
      setLoading(false);
    };
    load();
  }, [navigate, requestedCaseId, location.pathname]);

  const saveStep = useCallback(async (stepKey: string, stepData: any) => {
    if (!caseId) return false;
    setSaving(true);
    try {
      const updated = { ...intakeRef.current, [stepKey]: stepData };
      intakeRef.current = updated;
      const { error } = await supabase.rpc("update_case_safe", { _case_id: caseId, _intake_data: updated });
      if (error) throw error;
      setIntakeData(updated);
      const requiredKeys = caseType === "refi"
        ? ["personal", "refi_goal", "current_mortgage", "refi_property", "income", "liabilities", "refi_preferences", "declarations", "consent"]
        : ["personal", "property", "equity", "income", "liabilities", "mortgage_request", "preferences", "declarations", "consent"];
      // Documents are deliberately NOT part of intake completion. A customer may pay first
      // and return with documents later; operational SLA readiness is tracked separately.
      if (!intakeComplete && requiredKeys.every((k) => updated[k] && Object.keys(updated[k]).length > 0)) {
        const { error: subErr } = await supabase.rpc("submit_case_safe" as any, { _case_id: caseId });
        if (!subErr) {
          setIntakeComplete(true);
          if (status === "Draft") setStatus("WaitingForPayment");
          supabase.functions.invoke("case-email", { body: { case_id: caseId, event: "intake_complete" } }).catch(console.error);
          supabase.functions.invoke("generate-financial-score", { body: { case_id: caseId } }).catch(console.error);
        }
      }

      // Fire webhook
      await supabase.functions.invoke("webhook-handler", {
        body: { event_name: "intake_updated", case_id: caseId, payload: { step: stepKey } },
      });
      return true;
    } catch (e) {
      console.error("Save error:", e);
      toast({ title: "השמירה נכשלה", description: "הנתונים לא נשמרו. נסה שוב לפני מעבר לשלב הבא.", variant: "destructive" });
      return false;
    } finally {
      setSaving(false);
    }
  }, [caseId, caseType, intakeData, intakeComplete, status]);

  const saveStepAndNavigate = useCallback(async (stepKey: string, stepData: any, nextPath: string) => {
    const ok = await saveStep(stepKey, stepData);
    if (!ok) return;
    toast({ title: "נשמר בהצלחה " });
    navigate(`${nextPath}?caseId=${caseId}`);
  }, [saveStep, navigate, caseId]);

  // Silent save while typing (debounced by the step). Never completes the case or sends emails.
  const autoSave = useCallback(async (stepKey: string, stepData: any) => {
    if (!caseId) return;
    const saved = stepKey === "personal" ? normalizePersonalPhones(stepData) : stepData;
    const updated = { ...intakeRef.current, [stepKey]: saved };
    intakeRef.current = updated;
    setIntakeData(updated);
    const { error } = await supabase.rpc("update_case_safe", { _case_id: caseId, _intake_data: updated });
    if (error) console.error("Autosave failed:", error);
    else if (stepKey === "personal") rememberProfilePhone(saved?.borrower1?.phone);
  }, [caseId]);

  return {
    caseId,
    caseType,
    intakeData,
    intakeComplete,
    status,
    paymentSucceeded,
    loading,
    saving,
    saveStep,
    saveStepAndNavigate,
    autoSave,
    staffMode,
    settledDocTypes,
    refreshDocuments,
    paymentChoices,
    paymentCaseMissing,
  };
}

const DashboardCaseContext = createContext<ReturnType<typeof useDashboardCaseState> | null>(null);

export function DashboardCaseProvider({ children }: { children: ReactNode }) {
  const value = useDashboardCaseState();
  return createElement(DashboardCaseContext.Provider, { value },
    createElement(IntakeAutosaveContext.Provider, { value: value.autoSave }, children));
}

export function useDashboardCase() {
  const value = useContext(DashboardCaseContext);
  if (!value) throw new Error("Dashboard pages must use DashboardCaseProvider");
  return value;
}
