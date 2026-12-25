import { IntakeAutosaveContext } from "@/components/intake/IntakeAutosave";
import { householdNetIncome } from "@/lib/householdIncome";
import { restoreQuickCheckForCase } from "@/lib/quickCheckContinuation";
import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { useIntakeForm } from "@/hooks/useIntakeForm";
import { countMissingDocs } from "@/lib/docsComplete";
import { trackOnce } from "@/lib/analytics";
import { completedIntakeSteps } from "@/lib/intakeCompletion";
import { toast } from "@/hooks/use-toast";
import {
  NEW_CASE_STEPS, REFI_CASE_STEPS, SERVICE_GOALS,
  requiredDocsFor, contractStageOf,
  type CaseType, type CaseTypeSelection,
} from "@/types/intake";
import IntakeProgressBar from "@/components/intake/IntakeProgressBar";
import StepPersonal from "@/components/intake/StepPersonal";
import StepProperty from "@/components/intake/StepProperty";
import StepIncome from "@/components/intake/StepIncome";
import StepLiabilities from "@/components/intake/StepLiabilities";
import StepPreferences from "@/components/intake/StepPreferences";
import StepDocuments from "@/components/intake/StepDocuments";
import BankTransferConsent from "@/components/privacy/BankTransferConsent";
import StepConsent from "@/components/intake/StepConsent";
import StepSummary from "@/components/intake/StepSummary";
import StepEquity from "@/components/intake/StepEquity";
import StepMortgageRequest from "@/components/intake/StepMortgageRequest";
import StepDeclarations from "@/components/intake/StepDeclarations";
import StepRefiGoal from "@/components/intake/StepRefiGoal";
import StepCurrentMortgage from "@/components/intake/StepCurrentMortgage";
import StepRefiProperty from "@/components/intake/StepRefiProperty";
import StepRefiPreferences from "@/components/intake/StepRefiPreferences";
import { Home, RefreshCw, TrendingUp, Save } from "lucide-react";
import { intakeResumePath } from "@/lib/intakeEntry";
import { resolveOpenCaseRoute } from "@/lib/openCaseRoute";
import NewCaseButton from "@/components/NewCaseButton";

export default function IntakePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const resumeCaseId = searchParams.get("caseId");
  const forceNew = searchParams.get("new") === "1" && !resumeCaseId;
  const quickCheckToken = searchParams.get("quickCheck");
  const [entryGate, setEntryGate] = useState<"loading" | "new" | "go">(resumeCaseId || forceNew ? "go" : "loading");
  const [, setUser] = useState<any>(null);
  const [resumeLoading, setResumeLoading] = useState(!!resumeCaseId);
  const [quickCheckLoading, setQuickCheckLoading] = useState(!!quickCheckToken);
  const [quickCheckError, setQuickCheckError] = useState("");
  const [caseTypeSelection, setCaseTypeSelection] = useState<CaseTypeSelection | null>(() => {
    if (quickCheckToken) return null;
    try { if (localStorage.getItem("easymort_balance_check")) return "refi"; const g = JSON.parse(localStorage.getItem("easymort_quick_check") || "{}").answers?.goal; if (g) return g === "refi" ? "refi" : "new"; const p = JSON.parse(localStorage.getItem("easymort_quiz") || "{}").purpose; return p === "new" ? "new" : p === "refi" ? "refi" : p === "increase" ? "refi_plus" : null; } catch { return null; }
  });
  const [goal, setGoal] = useState("");
  const [uploadedDocs, setUploadedDocs] = useState<any[]>([]);

  // Derive DB case type and pre-set increase flag
  const caseType: CaseType | null = caseTypeSelection === "new" ? "new" : caseTypeSelection ? "refi" : null;
  const presetIncrease = caseTypeSelection === "refi_plus";

  // Keep the emailed continuation intact through sign-in, then restore its owned answers before opening a case.
  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!active) return;
      if (!user) {
        const next = `/intake${window.location.search}`;
        navigate(`/auth?next=${encodeURIComponent(next)}`);
        return;
      }
      setUser(user);
      if (!quickCheckToken) return;
      try {
        const restored = await restoreQuickCheckForCase(quickCheckToken);
        if (!active) return;
        setCaseTypeSelection(restored.answers.goal === "refi" ? "refi" : "new");
        setQuickCheckError("");
      } catch {
        if (active) setQuickCheckError("לא הצלחנו לטעון את נתוני הבדיקה. אפשר לפתוח תיק, והפרטים שתמלאו יישמרו כרגיל.");
      } finally {
        if (active) setQuickCheckLoading(false);
      }
    }).catch(() => {
      if (!active) return;
      setQuickCheckError("לא הצלחנו לטעון את נתוני הבדיקה. אפשר לפתוח תיק, והפרטים שתמלאו יישמרו כרגיל.");
      setQuickCheckLoading(false);
    });
    return () => { active = false; };
  }, [navigate, quickCheckToken]);

  // /intake without an id resumes the latest open case. A new row waits for an explicit confirmed click.
  useEffect(() => {
    if (resumeCaseId || forceNew) {
      setEntryGate("go");
      return;
    }
    if (quickCheckToken && quickCheckLoading) return;
    let active = true;
    setEntryGate("loading");
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) { setEntryGate("go"); return; }
      const route = await resolveOpenCaseRoute(user.id);
      if (!active) return;
      if (route.kind === "resume") {
        navigate(intakeResumePath(route), { replace: true });
        return;
      }
      if (route.kind === "payment") {
        navigate(`/dashboard/payment?caseId=${route.caseId}`, { replace: true });
        return;
      }
      if (route.kind === "dashboard") {
        navigate(`/dashboard?caseId=${route.caseId}`, { replace: true });
        return;
      }
      setEntryGate("new");
    })().catch(() => { if (active) setEntryGate("new"); });
    return () => { active = false; };
  }, [resumeCaseId, forceNew, quickCheckToken, quickCheckLoading, navigate]);

  // Resuming an existing case: adopt its type so the client continues where they stopped
  useEffect(() => {
    if (!resumeCaseId) return;
    let active = true;
    setResumeLoading(true);
    supabase.from("cases").select("case_type, goal").eq("id", resumeCaseId).maybeSingle().then(({ data }) => {
      if (!active) return;
      if (data) {
        setCaseTypeSelection(data.case_type === "new" ? "new" : "refi");
        if (data.goal) setGoal(data.goal);
      }
      setResumeLoading(false);
    });
    return () => { active = false; };
  }, [resumeCaseId]);

  if (resumeLoading || quickCheckLoading || entryGate === "loading") {
    return (
      <div className="bg-background flex items-center justify-center min-h-[60vh]" role="status">
        <div className="animate-pulse text-muted-foreground">{quickCheckLoading ? "טוען את נתוני הבדיקה לתיק..." : "טוען את התיק שלך..."}</div>
      </div>
    );
  }

  if (entryGate === "new" && !forceNew) {
    return (
      <div className="bg-background">
        <div className="container max-w-lg py-16 text-center space-y-4">
          <h1 className="font-display text-3xl font-black text-foreground">אין תיק פתוח להמשך</h1>
          <p className="text-muted-foreground">תיק חדש נפתח רק אחרי אישור, כדי שלא ייפתח תיק ריק נוסף.</p>
          <NewCaseButton size="lg">תיק חדש</NewCaseButton>
        </div>
      </div>
    );
  }

  // Case type selection screen
  if (!caseType) {

    return (
      <div className="bg-background">
        <div className="container max-w-2xl py-12">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-10">
            <h1 className="font-display text-3xl font-black text-foreground mb-2">פתיחת תיק חדש</h1>
            <p className="text-muted-foreground">בחר את סוג השירות המבוקש</p>
          </motion.div>

          {quickCheckError && <p role="alert" className="mb-6 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-foreground">{quickCheckError}</p>}

          {/* Case Type */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
            <TypeCard
              icon={Home}
              title="משכנתא חדשה"
              subtitle="רכישת נכס חדש"
              selected={caseTypeSelection === "new"}
              onClick={() => setCaseTypeSelection("new")}
            />
            <TypeCard
              icon={RefreshCw}
              title="מיחזור"
              subtitle="משכנתא קיימת"
              selected={caseTypeSelection === "refi"}
              onClick={() => setCaseTypeSelection("refi")}
            />
            <TypeCard
              icon={TrendingUp}
              title="מיחזור + הגדלה"
              subtitle="מיחזור עם סכום נוסף"
              selected={caseTypeSelection === "refi_plus"}
              onClick={() => setCaseTypeSelection("refi_plus")}
            />
          </div>

          {/* Goal */}
          <div className="mb-8">
            <h2 className="font-display font-bold text-foreground mb-4">מטרת השירות *</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SERVICE_GOALS.map((g) => (
                <button
                  key={g.value}
                  onClick={() => setGoal(g.value)}
                  className={`p-4 rounded-xl border text-sm text-right transition-all ${
                    goal === g.value
                      ? "bg-gold/10 border-gold/40 text-foreground font-semibold"
                      : "bg-card border-border text-muted-foreground hover:border-gold/20"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <IntakeFormFlow
      caseType={caseType}
      goal={goal}
      uploadedDocs={uploadedDocs}
      setUploadedDocs={setUploadedDocs}
      presetIncrease={presetIncrease}
      resumeCaseId={resumeCaseId}
      createNew={forceNew && !resumeCaseId}
      allowCachedPrefill={!quickCheckToken || !quickCheckError}
    />
  );
}

function IntakeFormFlow({
  caseType,
  goal,
  uploadedDocs,
  setUploadedDocs,
  presetIncrease,
  resumeCaseId,
  createNew,
  allowCachedPrefill,
}: {
  caseType: CaseType;
  goal: string;
  uploadedDocs: any[];
  setUploadedDocs: (docs: any[]) => void;
  presetIncrease: boolean;
  resumeCaseId?: string | null;
  createNew?: boolean;
  allowCachedPrefill: boolean;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const requestedStep = params.get("step");
  const { caseId, currentStep, intakeData, loading, saving, staffMode, goToStep, nextStep, prevStep, submitCase, saveDraft, savePatch, autosaveStep } =
    useIntakeForm(caseType, resumeCaseId, allowCachedPrefill, !!createNew);

  useEffect(() => {
    if (!caseId) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("caseId") === caseId) return;
    url.searchParams.set("caseId", caseId);
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
  }, [caseId]);


  // Show files already uploaded in earlier sessions
  useEffect(() => {
    if (!caseId) return;
    let active = true;
    supabase.from("case_documents").select("doc_type, file_name, file_path").eq("case_id", caseId).then(({ data }) => {
      if (!active || !data) return;
      setUploadedDocs(data.map((d) => ({ type: d.doc_type, fileName: d.file_name, filePath: d.file_path })));
    });
    return () => { active = false; };
  }, [caseId]);


  const steps = caseType === "new" ? NEW_CASE_STEPS : REFI_CASE_STEPS;
  useEffect(() => {
    if (loading || !requestedStep) return;
    const index = steps.findIndex(s => s.key === requestedStep);
    if (index >= 0) goToStep(index);
  }, [loading, requestedStep, caseId]);
  const docs = requiredDocsFor(caseType, intakeData);

  const hasBorrower2 = intakeData.personal?.borrowerCount === "2";
  const totalIncome = householdNetIncome(intakeData.income, hasBorrower2);
  const totalBalance = intakeData.current_mortgage?.totalBalance || 0;

  // Pre-set increase flag for refi_plus
  useEffect(() => {
    if (presetIncrease && caseType === "refi" && intakeData.refi_goal && !intakeData.refi_goal.wantsIncrease) {
      // Will be set when user reaches refi_goal step
    }
  }, [presetIncrease, caseType, intakeData]);

  const handleSubmit = async () => {
    if (!caseId) {
      toast({ title: "התיק עדיין נטען", description: "המתן שנייה ונסה שוב. אם הבעיה חוזרת, רענן את הדף — הנתונים שמורים.", variant: "destructive" });
      return;
    }
    let missing = 0;
    try {
      missing = await countMissingDocs(caseId, caseType, { deferredCountsAsComplete: false });
    } catch (e) {
      console.error(e);
    }
    // Missing documents no longer block submission — the client can pay and send them later
    const ok = await submitCase(goal);
    if (!ok) return;
    if (missing === 0 && !staffMode) trackOnce("docs_complete", caseId, { case_type: caseType });
    if (missing > 0) {
      toast({
        title: "התיק הוגש — נותרו מסמכים להשלמה",
        description: `${missing} מסמכים עדיין חסרים. ניתן להעלות אותם בכל שלב מהאזור האישי. בדיקת התיק מתחילה לאחר התשלום וקבלת המסמכים.`,
      });
    }
    navigate(`/dashboard/payment?caseId=${caseId}`);
  };


  // Continuing from the documents step marks anything still missing as "will be sent later"
  const handleDocsNext = async (stepKey: string) => {
    const cur: string[] = intakeData.deferred_docs ?? [];
    const stillMissing = docs
      .filter((d) => d.required)
      .map((d) => d.type)
      .filter((t) => !uploadedDocs.some((u) => u.type === t) && !cur.includes(t));
    const next = currentStep + 1;
    const ok = await savePatch(
      { [stepKey]: { completed: true }, deferred_docs: [...cur, ...stillMissing] },
      next
    );
    if (ok) goToStep(next);
  };

  const docsProps = (stepKey: string) => ({
    docs,
    caseId,
    uploadedDocs,
    onUploaded: (d: any) => setUploadedDocs([...uploadedDocs, d]),
    deferredDocs: (intakeData.deferred_docs ?? []) as string[],
    onToggleDefer: (t: string) => {
      const cur: string[] = intakeData.deferred_docs ?? [];
      saveDraft("deferred_docs", cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]);
    },
    onNext: () => handleDocsNext(stepKey),
    onBack: prevStep,
    ...(caseType === "new" ? {
      contractStage: contractStageOf(intakeData),
      onContractStageChange: (value: "signed" | "pre_approval") => { saveDraft("contract_stage", value); },
    } : {}),
  });

  const renderStep = () => {

    const stepKey = steps[currentStep]?.key;
    const defaults = intakeData[stepKey] || {};

    if (caseType === "new") {
      switch (stepKey) {
        case "personal": return <StepPersonal defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} saving={saving} prefillFromAccount={!staffMode} />;
        case "property": return <StepProperty defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} />;
        case "equity": return <StepEquity defaultValues={defaults} suggestedAmount={intakeData.property?.ownEquity || 0} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} />;
        case "income": return <StepIncome defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} hasBorrower2={hasBorrower2} estimatedHouseholdIncome={Number(intakeData.quick_check?.answers?.income) || undefined} />;
        case "liabilities": return <StepLiabilities defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} totalIncome={totalIncome} />;
        case "mortgage_request": return <StepMortgageRequest defaultValues={defaults} suggestedAmount={intakeData.property?.requestedMortgage || 0} suggestedMaxPayment={intakeData.liabilities?.maxDesiredPayment || 0} previousPreferences={intakeData.liabilities || {}} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} />;
        case "preferences": return <StepPreferences defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} />;
        case "declarations": return <StepDeclarations defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} />;
        case "documents": return <StepDocuments {...docsProps(stepKey)}><BankTransferConsent caseId={caseId} staffMode={staffMode} /></StepDocuments>;

        case "consent": return <StepConsent defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} />;
        case "summary": return <StepSummary steps={steps} intakeData={intakeData} onEdit={goToStep} onSubmit={handleSubmit} loading={loading} caseId={caseId} docs={docs} />;
        default: return <PlaceholderStep stepKey={stepKey} onNext={() => nextStep(stepKey, { completed: true })} onBack={prevStep} />;
      }
    } else {
      switch (stepKey) {
        case "personal": return <StepPersonal defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} saving={saving} prefillFromAccount={!staffMode} />;
        case "refi_goal": {
          const refiDefaults = presetIncrease ? { ...defaults, wantsIncrease: defaults.wantsIncrease || "yes" } : defaults;
          return <StepRefiGoal defaultValues={refiDefaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} />;
        }
        case "current_mortgage": return <StepCurrentMortgage defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} />;
        case "refi_property": return <StepRefiProperty defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} totalBalance={totalBalance} />;
        case "income": return <StepIncome defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} hasBorrower2={hasBorrower2} estimatedHouseholdIncome={Number(intakeData.quick_check?.answers?.income) || undefined} />;
        case "liabilities": return <StepLiabilities defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} totalIncome={totalIncome} />;
        case "refi_preferences": return <StepRefiPreferences defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} saving={saving} />;
        case "documents": return <StepDocuments {...docsProps(stepKey)}><BankTransferConsent caseId={caseId} staffMode={staffMode} /></StepDocuments>;
        case "consent": return <StepConsent defaultValues={defaults} onNext={(d) => nextStep(stepKey, d)} onBack={prevStep} />;
        case "summary": return <StepSummary steps={steps} intakeData={intakeData} onEdit={goToStep} onSubmit={handleSubmit} loading={loading} caseId={caseId} docs={docs} />;
        default: return <PlaceholderStep stepKey={stepKey} onNext={() => nextStep(stepKey, { completed: true })} onBack={prevStep} />;
      }
    }
  };

  if (loading && !caseId) {
    return (
      <div className="bg-background flex items-center justify-center min-h-[60vh]">
        <div className="animate-pulse text-muted-foreground">טוען תיק...</div>
      </div>
    );
  }

  return (
    <div className="bg-background">
        <div className="container max-w-3xl py-8 min-w-0 overflow-x-clip">
        {saving && (
          <div className="fixed top-4 left-4 z-50 flex items-center gap-2 bg-card px-3 py-2 rounded-lg shadow-lg border border-border text-xs text-muted-foreground">
            <Save size={12} className="animate-spin" />
            שומר טיוטה...
          </div>
        )}

        <IntakeProgressBar steps={steps} currentStep={currentStep} completedSteps={completedIntakeSteps(intakeData, caseType)} onStepClick={goToStep} />
        {staffMode && <p role="status" className="mb-4 rounded-lg border border-primary/40 bg-primary/10 p-3 text-sm">מצב מנהל: מוצג התיק של הלקוח. השינויים נשמרים בתיק שלו.</p>}
        <p className="mb-6 text-sm text-muted-foreground">ההתקדמות נשמרת אוטומטית, אפשר לחזור ולהמשיך מאותה נקודה</p>

        <AnimatePresence mode="wait">
          <div key={currentStep}>
            <IntakeAutosaveContext.Provider value={autosaveStep}>{renderStep()}</IntakeAutosaveContext.Provider>
          </div>
        </AnimatePresence>
      </div>
    </div>
  );
}

// Placeholder for steps not yet built
function PlaceholderStep({ stepKey, onNext, onBack }: { stepKey: string; onNext: () => void; onBack: () => void }) {
  return (
    <motion.div className="space-y-6 py-8" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <h2 className="font-display text-xl font-bold text-foreground">שלב: {stepKey}</h2>
      <p className="text-muted-foreground">שלב זה ייבנה בהמשך</p>
      <div className="intake-actions flex gap-3">
        <button onClick={onBack} className="px-4 py-2 rounded-lg border border-border text-sm">← חזרה</button>
        <button onClick={onNext} className="px-4 py-2 rounded-lg bg-gold-gradient text-accent-foreground text-sm font-bold">המשך ←</button>
      </div>
    </motion.div>
  );
}

function TypeCard({
  icon: Icon,
  title,
  subtitle,
  selected,
  onClick,
}: {
  icon: React.ElementType;
  title: string;
  subtitle: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      onClick={onClick}
      className={`p-6 rounded-2xl border-2 text-right transition-all ${
        selected
          ? "bg-gold/10 border-gold shadow-gold"
          : "bg-card border-border hover:border-gold/30"
      }`}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.98 }}
    >
      <Icon size={28} className={selected ? "text-gold" : "text-muted-foreground"} />
      <h3 className="font-display text-lg font-bold text-foreground mt-3">{title}</h3>
      <p className="text-sm text-muted-foreground">{subtitle}</p>
    </motion.button>
  );
}
