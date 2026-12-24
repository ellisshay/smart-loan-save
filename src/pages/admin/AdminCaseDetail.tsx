import { openDocumentSecure, logAudit, hasConsent } from "@/lib/privacy";
import { changeCaseStatus, markSentToBank, SEND_TO_BANK_METHODS, todayIsoDate, type SentToBankInput } from "@/lib/admin/caseStatusActions";
import { ISRAELI_BANKS, requiredDocsFor, contractStageOf, CONTRACT_STAGE_OPTIONS } from "@/types/intake";
import { LEVEL_UI, MANUAL_DECISIONS, levelOf } from "@/lib/docValidation";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import AdminIntakeOverview from "@/components/intake/AdminIntakeOverview";
import ReminderHistory from "@/components/admin/ReminderHistory";
import { motion } from "framer-motion";
import { useParams, Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { CASE_STATUSES, CaseStatus, STATUS_OPTIONS } from "@/types/admin";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import TenderSection from "@/components/tender/TenderSection";
import { toast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  FileText,
  Send,
  Download,
  CheckCircle2,
  XCircle,
  Mail,
  User,
  Phone,
  Banknote,
  Target,
  Clock,
  MessageSquare,
  FolderOpen,
  Globe,
} from "lucide-react";
import { entrySummary } from "@/lib/entryAttribution";

interface CaseDetail {
  id: string;
  case_number: string;
  case_type: "new" | "refi";
  status: CaseStatus;
  goal: string | null;
  intake_complete: boolean;
  current_step: number;
  payment_succeeded: boolean;
  created_at: string;
  updated_at: string;
  selected_mix: string | null;
  sla_started_at: string | null;
  sla_due_at: string | null;
  intake_data: Record<string, any>;
  user_id: string;
  assigned_advisor_id?: string | null;
}

interface DocRow {
  id: string;
  doc_type: string;
  file_name: string;
  ai_extracted_data?: any;
  file_path: string;
  uploaded_at: string;
}

export default function AdminCaseDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [caseData, setCaseData] = useState<CaseDetail | null>(null);
  const [profile, setProfile] = useState<{ first_name: string | null; last_name: string | null; email: string | null; phone: string | null } | null>(null);
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [showSentToBank, setShowSentToBank] = useState(false);
  const [sentToBank, setSentToBank] = useState<SentToBankInput>({ bank: "", otherBank: "", sentOn: todayIsoDate(), method: "" });
  const [sentToBankBusy, setSentToBankBusy] = useState(false);
  const [sentToBankError, setSentToBankError] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [showManualPayment, setShowManualPayment] = useState(false);
  const [manualMethod, setManualMethod] = useState<"cash" | "bank_transfer">("bank_transfer");
  const [manualReference, setManualReference] = useState("");
  const [manualAmount, setManualAmount] = useState("3450");
  const [manualError, setManualError] = useState<string | null>(null);
  const [showRelease, setShowRelease] = useState(false);
  const [releaseNote, setReleaseNote] = useState("");
  const [releaseBusy, setReleaseBusy] = useState(false);
  const [releaseError, setReleaseError] = useState<string | null>(null);
  const [manualBusy, setManualBusy] = useState(false);

  const { data: loaded, isPending: loading, error: loadError, refetch } = useQuery({
    queryKey: ["admin-case-detail", id],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return { denied: "/auth" };
      const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin");
      if (roleError) throw roleError;
      if (!isAdmin) return { denied: "/" };

      const { data: c, error: caseError } = await supabase
        .from("cases")
        .select("*")
        .eq("id", id!)
        .maybeSingle();
      if (caseError) throw caseError;
      if (!c) return { missing: true };

      // Profile
      const { data: p, error: profileError } = await supabase
        .from("profiles")
        .select("first_name, last_name, email, phone")
        .eq("user_id", c.user_id)
        .maybeSingle();
      if (profileError) throw profileError;

      // Documents
      const { data: d, error: docsError } = await supabase
        .from("case_documents")
        .select("id, doc_type, file_name, file_path, uploaded_at, ai_extracted_data")
        .eq("case_id", c.id);
      if (docsError) throw docsError;
      const bankConsent = await hasConsent(c.user_id, "bank_data_transfer");
      return { c, p, d: d || [], bankConsent };
    },
    retry: false,
  });

  useEffect(() => {
    if (loaded?.denied) { navigate(loaded.denied); return; }
    if (loaded?.c) {
      setCaseData({ ...loaded.c, status: loaded.c.status as CaseStatus, intake_data: (loaded.c.intake_data as Record<string, any>) || {} });
      setProfile(loaded.p);
      setDocs(loaded.d);
    } else setCaseData(null);
  }, [loaded, navigate]);

  if (loading) {
    return (
      <div className="p-6 md:p-8 max-w-5xl space-y-6">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Skeleton className="lg:col-span-2 h-64 rounded-xl" />
          <Skeleton className="h-64 rounded-xl" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return <div className="p-6 space-y-4" role="alert">
      <h1 className="text-2xl font-bold">לא ניתן לטעון את פרטי התיק</h1>
      <p className="text-muted-foreground">המידע לא נטען. נסו שוב לפני המשך הטיפול.</p>
      <Button onClick={() => refetch()}>נסה שוב</Button>
    </div>;
  }

  if (!caseData) {
    return (
      <div className="p-8 text-center">
        <h1 className="font-display text-2xl font-bold text-foreground mb-4">תיק לא נמצא</h1>
        <Link to="/admin/cases" className="text-gold hover:underline">חזרה לרשימה</Link>
      </div>
    );
  }

  const status = CASE_STATUSES[caseData.status];
  const intake = caseData.intake_data;
  const b1 = intake?.personal?.borrower1 || {};

  const profileName = profile
    ? [profile.first_name, profile.last_name].filter(Boolean).join(" ")
    : "";
  const b1Name = [b1.firstName, b1.lastName].filter(Boolean).join(" ");
  const clientName = profileName || b1Name || b1.name || "ללא שם";
  const clientPhone = profile?.phone || b1.phone || "-";
  const clientEmail = profile?.email || b1.email || "-";

  const openSentToBank = () => {
    setSentToBank({ bank: "", otherBank: "", sentOn: todayIsoDate(), method: "" });
    setSentToBankError(null);
    setShowSentToBank(true);
  };

  const handleStatusChange = async (newStatus: CaseStatus) => {
    if (newStatus === caseData.status || statusBusy) return;
    // "Sent to bank" needs the bank, date and method on record, so it goes through its own form.
    if (newStatus === "SentToBank") { openSentToBank(); return; }
    setStatusBusy(true);
    const result = await changeCaseStatus(caseData.id, newStatus);
    setStatusBusy(false);
    if (!result.ok) {
      toast({ title: "הסטטוס לא עודכן", description: `${result.error}. הלקוח לא קיבל הודעה.`, variant: "destructive" });
      return;
    }
    setCaseData(prev => prev ? { ...prev, status: newStatus } : prev);
    toast({ title: "סטטוס עודכן", description: `הסטטוס שונה ל: ${CASE_STATUSES[newStatus].label}` });
  };

  const setDocDecision = async (doc: DocRow, decision: typeof MANUAL_DECISIONS[number]) => {
    const prevData = doc.ai_extracted_data || {};
    const autoResult = prevData.auto_result ?? { level: levelOf(prevData), overall: prevData.overall };
    const next = {
      ...prevData,
      level: decision.level,
      overall: decision.overall,
      auto_result: autoResult,
      manual_review: { decision: decision.key, label: decision.label, at: new Date().toISOString() },
      summary: decision.label,
    };
    const { error } = await supabase.from("case_documents").update({ ai_extracted_data: next }).eq("id", doc.id);
    if (error) return toast({ title: "שגיאה", description: error.message, variant: "destructive" });
    await logAudit("document_manual_review", {
      caseId: caseData?.id,
      objectType: "case_document",
      objectId: doc.id,
      metadata: { decision: decision.key, label: decision.label, auto_result: autoResult },
    });
    setDocs(prev => prev.map(d => d.id === doc.id ? { ...d, ai_extracted_data: next } : d));
    toast({ title: "ההחלטה נשמרה", description: `${doc.file_name}: ${decision.label}` });
  };

  const handleDownloadDoc = async (filePath: string) => {
    await openDocumentSecure(filePath, caseData?.id);
  };

  const confirmSentToBank = async () => {
    if (!caseData || sentToBankBusy) return;
    setSentToBankBusy(true);
    setSentToBankError(null);
    const result = await markSentToBank(caseData.id, caseData.user_id, sentToBank);
    setSentToBankBusy(false);
    if (!result.ok) {
      setSentToBankError(result.reason === "save_failed" ? `${result.error}. הסטטוס לא עודכן והלקוח לא קיבל הודעה.` : result.error);
      return;
    }
    setCaseData(prev => prev ? { ...prev, status: "SentToBank" } : prev);
    setShowSentToBank(false);
    toast({ title: "התיק סומן כנשלח לבנק", description: "הפרטים נרשמו ביומן והלקוח קיבל עדכון סטטוס." });
    if (!result.auditLogged) {
      toast({ title: "הרישום ביומן נכשל", description: "הסטטוס נשמר, אבל פרטי השליחה לא נרשמו ביומן. רשמו אותם בהערות התיק.", variant: "destructive" });
    }
  };

  // Lets the customer get a new payment page after a dead one. The database keeps who, when and why.
  const confirmRelease = async () => {
    if (!caseData || releaseBusy) return;
    const note = releaseNote.trim();
    if (note.length < 5) { setReleaseError("יש לכתוב מה נבדק בקרדקום ומה נמצא."); return; }
    setReleaseError(null);
    setReleaseBusy(true);
    const { error } = await (supabase as any).rpc("admin_release_payment_page", { _case_id: caseData.id, _note: note });
    setReleaseBusy(false);
    if (error) {
      setReleaseError(/no open payment page/.test(error.message) ? "אין לתיק טופס תשלום פתוח לשחרר."
        : /already paid/.test(error.message) ? "התיק כבר שולם." : "הטופס לא שוחרר. נסו שוב, ואם זה חוזר בדקו שהשינוי במסד הופעל.");
      return;
    }
    setShowRelease(false);
    setReleaseNote("");
    toast({ title: "טופס התשלום שוחרר", description: "הלקוח יכול לפתוח טופס חדש. הבירור נרשם ביומן הפעולות." });
  };

  const confirmManualPayment = async () => {
    if (!caseData || manualBusy) return;
    const reference = manualReference.trim();
    const amount = Number(manualAmount.replace(/,/g, ""));
    if (reference.length < 3) { setManualError("יש להזין אסמכתה: מספר העברה, מספר קבלה או מספר חשבונית."); return; }
    if (!Number.isFinite(amount) || amount <= 0) { setManualError("יש להזין את הסכום שהתקבל בפועל."); return; }
    setManualError(null);
    setManualBusy(true);
    // The reference and the amount are checked again and written to the audit log by the database.
    const { error } = await (supabase as any).rpc("admin_mark_payment", {
      _case_id: caseData.id, _method: manualMethod, _reference: reference, _amount: amount,
    });
    setManualBusy(false);
    if (error) {
      setManualError(/already paid/.test(error.message) ? "התיק כבר מסומן כשולם." : "התשלום לא נרשם. נסו שוב, ואם זה חוזר בדקו שהשינוי במסד הופעל.");
      return;
    }
    setCaseData(prev => prev ? { ...prev, payment_succeeded: true, status: "PaymentSucceeded" } : prev);
    setShowManualPayment(false);
    supabase.functions.invoke("case-email", { body: { case_id: caseData.id, event: "payment_confirmed" } }).catch(console.error);
    toast({ title: "התשלום החיצוני נרשם", description: "האסמכתה והסכום נשמרו ביומן הפעולות." });
  };

  const mortgageAmount = intake.mortgageAmount || intake.propertyValue || 0;
  const income = intake.monthlyIncome || 0;

  const requiredDocs = requiredDocsFor(caseData.case_type, intake).filter(d => d.required);
  const uploadedDocTypes = new Set(docs.map(d => d.doc_type));
  const deferredDocTypes: string[] = Array.isArray(intake?.deferred_docs) ? intake.deferred_docs : [];
  const contractStage = caseData.case_type === "new" ? contractStageOf(intake) : null;

  return (
    <div className="p-4 md:p-8 max-w-5xl min-w-0">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <Link to="/admin/cases" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
          <ArrowLeft size={16} />
          חזרה לרשימת תיקים
        </Link>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display text-3xl font-black text-foreground">{clientName}</h1>
            <p className="text-sm text-muted-foreground font-mono">{caseData.case_number}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link to={`/dashboard/personal?caseId=${caseData.id}`}>השלמת פרטים טלפונית</Link>
            </Button>
            {!caseData.payment_succeeded && (
              <>
                <Button size="sm" variant="cta" asChild>
                  <Link to={`/dashboard/payment?caseId=${caseData.id}`}>תשלום טלפוני / קישור לתשלום</Link>
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowManualPayment(true)}>
                  רישום תשלום חיצוני
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowRelease(true)}>
                  שחרור טופס תשלום
                </Button>
              </>
            )}
            <span className={`px-4 py-1.5 rounded-full text-sm font-semibold ${status.color}`}>
              {status.label}
            </span>
          </div>
        </div>
      </motion.div>

      {loaded?.bankConsent === false && (
        <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl border-2 border-destructive/40 bg-destructive/10 p-4">
          <XCircle size={20} className="text-destructive shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-foreground">חסרה הסכמה להעברת מידע לבנקים</p>
            <p className="text-sm text-muted-foreground">אסור להעביר את התיק לאף בנק עד שהלקוח יאשר. הלקוח רואה את ההסכמה כפעולה הבאה באזור האישי ובשלב המסמכים. צוות לא יכול לתת אותה בשמו.</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Client Details */}
          <motion.div className="bg-card rounded-xl p-6 shadow-card border border-border" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}>
            <h2 className="font-display text-lg font-bold text-foreground mb-4 flex items-center gap-2">
              <User size={18} className="text-gold" />
              פרטי לקוח
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InfoRow icon={User} label="שם" value={clientName} />
              <InfoRow icon={Phone} label="טלפון" value={clientPhone} />
              <InfoRow icon={Mail} label="אימייל" value={clientEmail} />
              <InfoRow icon={Target} label="יעד" value={caseData.goal || "-"} />
              <InfoRow icon={FolderOpen} label="סוג תיק" value={caseData.case_type === "refi" ? "מיחזור משכנתא" : "משכנתא חדשה"} />
              <InfoRow icon={Clock} label="נוצר" value={new Date(caseData.created_at).toLocaleDateString("he-IL")} />
              <InfoRow icon={Globe} label="עמוד כניסה" value={entrySummary(intake?.attribution)} />
              {mortgageAmount > 0 && (
                <InfoRow icon={Banknote} label="סכום משכנתא" value={`₪${Number(mortgageAmount).toLocaleString()}`} />
              )}
              {income > 0 && (
                <InfoRow icon={Banknote} label="הכנסה חודשית" value={`₪${Number(income).toLocaleString()}`} />
              )}
            </div>
          </motion.div>

          <AdminIntakeOverview caseId={caseData.id} type={caseData.case_type} data={intake} currentStep={caseData.current_step} updatedAt={caseData.updated_at} submitted={caseData.intake_complete} paid={caseData.payment_succeeded} docs={docs} />

          <ReminderHistory caseId={caseData.id} />

          {/* Documents */}
          <motion.div className="bg-card rounded-xl p-6 shadow-card border border-border" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <h2 className="font-display text-lg font-bold text-foreground mb-4 flex items-center gap-2">
              <FileText size={18} className="text-gold" />
              מסמכים ({docs.length})
            </h2>

            {/* Uploaded docs */}
            {docs.length > 0 && (
              <div className="space-y-2 mb-4">
                {docs.map((doc) => {
                  const v = doc.ai_extracted_data || {};
                  const lvl = levelOf(v);
                  const ui = lvl ? LEVEL_UI[lvl] : undefined;
                  const checks: any[] = v.cross_check || [];
                  return (
                    <div key={doc.id} className={`p-3 rounded-lg border space-y-2 ${ui?.row ?? "border-border bg-muted/20"}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-sm text-foreground block truncate">{doc.file_name}</span>
                          <span className="text-xs text-muted-foreground">
                            {doc.doc_type} · {ui?.label ?? "טרם נבדק"}
                            {v.quality?.score != null ? ` · איכות סריקה ${v.quality.score}/100` : ""}
                          </span>
                          {v.manual_review && (
                            <span className="text-[11px] text-muted-foreground block">
                              החלטת מפעיל: {v.manual_review.label} · תוצאה אוטומטית מקורית: {v.auto_result?.level ?? "-"}
                            </span>
                          )}
                        </div>
                        <button onClick={() => handleDownloadDoc(doc.file_path)} className="text-xs text-primary font-semibold hover:underline flex items-center gap-1 shrink-0"><Download size={14} />צפייה</button>
                      </div>

                      {v.summary && <p className="text-xs text-foreground">{v.summary}</p>}

                      {checks.map((c: any, i: number) => (
                        <div key={i} className="text-[11px] rounded-md bg-card/60 border border-border/60 p-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-foreground">{c.field}</span>
                            <span className={c.level === "green" ? "text-success" : c.level === "red" ? "text-destructive" : "text-warning"}>
                              {c.level === "green" ? "תואם" : c.level === "red" ? "אי התאמה מהותית" : "לבדיקה"}
                              {c.confidence != null ? ` · ביטחון ${c.confidence}%` : ""}
                              {c.diff_pct != null ? ` · פער ${Math.round(Math.abs(c.diff_pct))}%` : ""}
                            </span>
                          </div>
                          <p className="text-muted-foreground">נמסר: {c.declared ?? "-"} | במסמך: {c.extracted ?? c.found ?? "-"}</p>
                          {(c.normalized_declared || c.normalized_extracted) && (
                            <p className="text-muted-foreground">אחרי נרמול: {c.normalized_declared ?? "-"} | {c.normalized_extracted ?? "-"}</p>
                          )}
                          {c.reason && <p className="text-muted-foreground">{c.reason}</p>}
                        </div>
                      ))}

                      {(v.authenticity?.flags || []).map((f: string, i: number) => <p key={i} className="text-xs text-destructive">• {f}</p>)}

                      <div className="flex flex-wrap gap-2 pt-1">
                        {MANUAL_DECISIONS.map((d) => (
                          <button
                            key={d.key}
                            onClick={() => setDocDecision(doc, d)}
                            className={`text-[11px] px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                              v.manual_review?.decision === d.key
                                ? LEVEL_UI[d.level as "green" | "yellow" | "red"].cls
                                : "border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {caseData.case_type === "new" && (
              <p className="text-xs text-muted-foreground mb-3">
                חוזה רכישה: {contractStage ? CONTRACT_STAGE_OPTIONS.find(o => o.value === contractStage)!.label : "הלקוח טרם ענה (החוזה נשאר מסמך חובה)"}
              </p>
            )}

            {/* Missing required docs */}
            {requiredDocs.filter(d => !uploadedDocTypes.has(d.type)).map(doc => (
              <div key={doc.type} className="flex items-center justify-between p-3 rounded-lg bg-warning/5 mb-2">
                <div className="flex items-center gap-3">
                  <XCircle size={18} className="text-warning" />
                  <span className="text-sm text-foreground">{doc.label}</span>
                </div>
                <span className="text-xs text-warning font-semibold">{deferredDocTypes.includes(doc.type) ? "יישלח במועד אחר" : "חסר"}</span>
              </div>
            ))}
          </motion.div>
        </div>

        {/* Right Column - Actions */}
        <div className="space-y-6">
          {/* Status Change */}
          <motion.div className="bg-card rounded-xl p-6 shadow-card border border-border" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
            <h2 className="font-display text-lg font-bold text-foreground mb-4">שינוי סטטוס</h2>
            <select
              value={caseData.status}
              onChange={(e) => handleStatusChange(e.target.value as CaseStatus)}
              disabled={statusBusy}
              aria-label="סטטוס התיק"
              className="w-full h-11 px-3 rounded-lg border border-input bg-background text-foreground text-sm mb-3"
            >
              {STATUS_OPTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </motion.div>

          {/* Actions */}
          <motion.div className="bg-card rounded-xl p-6 shadow-card border border-border space-y-3" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
            <h2 className="font-display text-lg font-bold text-foreground mb-2">פעולות</h2>

            <Button
              variant="outline"
              className="w-full justify-start gap-3"
              onClick={openSentToBank}
              disabled={caseData.status === "SentToBank" || caseData.status === "ClosedWon" || loaded?.bankConsent === false}
            >
              <Send size={18} />
              סימון שהתיק נשלח לבנק
            </Button>
            <p className="text-xs text-muted-foreground">שליחת המסמכים לבנק נעשית מחוץ לאתר. כאן רושמים לאיזה בנק, מתי ואיך נשלח.</p>
          </motion.div>

          {/* SLA */}
          <motion.div className="bg-card rounded-xl p-6 shadow-card border border-border" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
            <h2 className="font-display text-lg font-bold text-foreground mb-3 flex items-center gap-2">
              <Clock size={18} />
              SLA
            </h2>
            <SLAIndicator
              startedAt={caseData.sla_started_at}
              dueAt={caseData.sla_due_at}
              createdAt={caseData.created_at}
              status={caseData.status}
            />
          </motion.div>
        </div>
      </div>

      <div className="mt-8">
        <TenderSection caseId={caseData.id} clientName={clientName} intake={{ ...caseData.intake_data, goal: caseData.goal }} caseStatus={status.label} createdAt={caseData.created_at} assignedAdvisorId={caseData.assigned_advisor_id ?? null} />
      </div>

      {showRelease && (
        <div className="fixed inset-0 z-50 bg-foreground/50 flex items-center justify-center p-4">
          <div className="bg-card rounded-2xl p-6 shadow-lg max-w-md w-full" role="dialog" aria-labelledby="release-title">
            <h2 id="release-title" className="font-display text-xl font-bold text-foreground mb-2">שחרור טופס תשלום פתוח</h2>
            <p className="text-sm text-muted-foreground mb-4">
              לתיק יכול להיות טופס תשלום אחד בלבד, כדי שלא ייווצר חיוב כפול. אם הלקוח נתקע בטופס שאינו עובד, בדקו קודם במערכת קרדקום שהטופס הקודם לא חויב, ורק אז שחררו. אחרי השחרור הלקוח יוכל לפתוח טופס חדש.
            </p>
            <label htmlFor="release-note" className="block text-sm font-medium text-foreground mb-2">מה נבדק ומה נמצא</label>
            <textarea
              id="release-note"
              value={releaseNote}
              onChange={(e) => setReleaseNote(e.target.value)}
              maxLength={300}
              rows={3}
              className="w-full px-3 py-2 rounded-lg border border-input bg-background text-foreground text-sm mb-4"
            />
            {releaseError && <p role="alert" className="text-sm text-destructive mb-4">{releaseError}</p>}
            <div className="flex gap-3">
              <Button variant="cta" onClick={confirmRelease} disabled={releaseBusy} className="flex-1">
                {releaseBusy ? "משחרר..." : "שחרור הטופס"}
              </Button>
              <Button variant="outline" onClick={() => setShowRelease(false)}>ביטול</Button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Payment Approval Modal */}
      {showManualPayment && (
        <div className="fixed inset-0 z-50 bg-foreground/50 flex items-center justify-center p-4">
          <motion.div
            className="bg-card rounded-2xl p-6 shadow-lg max-w-md w-full"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <h2 className="font-display text-xl font-bold text-foreground mb-2">רישום תשלום שהתקבל מחוץ לאתר</h2>
            <p className="text-sm text-muted-foreground mb-4">
              רק לתשלום שכבר התקבל ואומת בהעברה בנקאית או במזומן. התיק יסומן כשולם בלי חיוב בכרטיס, והאסמכתה והסכום יישמרו ביומן הפעולות.
            </p>
            <label htmlFor="manual-method" className="block text-sm font-medium text-foreground mb-2">אופן התשלום</label>
            <select
              id="manual-method"
              value={manualMethod}
              onChange={(e) => setManualMethod(e.target.value as typeof manualMethod)}
              className="w-full h-11 px-3 rounded-lg border border-input bg-background text-foreground text-sm mb-4"
            >
              <option value="bank_transfer">העברה בנקאית</option>
              <option value="cash">מזומן</option>
            </select>
            <label htmlFor="manual-reference" className="block text-sm font-medium text-foreground mb-2">אסמכתה</label>
            <input
              id="manual-reference"
              value={manualReference}
              onChange={(e) => setManualReference(e.target.value)}
              maxLength={80}
              dir="ltr"
              placeholder="מספר העברה / קבלה / חשבונית"
              className="w-full h-11 px-3 rounded-lg border border-input bg-background text-foreground text-sm mb-4 text-right"
            />
            <label htmlFor="manual-amount" className="block text-sm font-medium text-foreground mb-2">הסכום שהתקבל (₪)</label>
            <input
              id="manual-amount"
              value={manualAmount}
              onChange={(e) => setManualAmount(e.target.value)}
              inputMode="decimal"
              dir="ltr"
              className="w-full h-11 px-3 rounded-lg border border-input bg-background text-foreground text-sm mb-4 text-right"
            />
            {manualError && <p role="alert" className="text-sm text-destructive mb-4">{manualError}</p>}
            <div className="flex gap-3">
              <Button variant="cta" onClick={confirmManualPayment} disabled={manualBusy} className="flex-1">
                {manualBusy ? "רושם..." : "רישום התשלום"}
              </Button>
              <Button variant="outline" onClick={() => setShowManualPayment(false)}>ביטול</Button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Mark as sent to bank: records what staff did outside the site. Sends nothing to the bank. */}
      {showSentToBank && (
        <div className="fixed inset-0 z-50 bg-foreground/50 flex items-center justify-center p-4">
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sent-to-bank-title"
            className="bg-card rounded-2xl p-6 shadow-lg max-w-md w-full max-h-[90vh] overflow-y-auto"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
          >
            <h2 id="sent-to-bank-title" className="font-display text-xl font-bold text-foreground mb-2 flex items-center gap-2">
              <Send size={20} className="text-gold" />
              סימון שהתיק נשלח לבנק
            </h2>
            <p className="text-sm text-muted-foreground mb-4">
              האתר לא שולח מסמכים לבנק. רשמו כאן את השליחה שביצעתם. הפרטים נשמרים ביומן, והלקוח יקבל עדכון סטטוס רק אחרי שהשמירה הצליחה.
            </p>
            <label htmlFor="sent-bank" className="block text-sm font-medium text-foreground mb-1">בנק</label>
            <select
              id="sent-bank"
              value={sentToBank.bank}
              onChange={(e) => setSentToBank(s => ({ ...s, bank: e.target.value }))}
              className="w-full h-11 px-3 rounded-lg border border-input bg-background text-foreground text-sm mb-3"
            >
              <option value="">בחרו בנק</option>
              {ISRAELI_BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
            {sentToBank.bank === "אחר" && (
              <>
                <label htmlFor="sent-bank-other" className="block text-sm font-medium text-foreground mb-1">שם הבנק</label>
                <input
                  id="sent-bank-other"
                  value={sentToBank.otherBank ?? ""}
                  onChange={(e) => setSentToBank(s => ({ ...s, otherBank: e.target.value }))}
                  className="w-full h-11 px-3 rounded-lg border border-input bg-background text-foreground text-sm mb-3"
                />
              </>
            )}
            <label htmlFor="sent-date" className="block text-sm font-medium text-foreground mb-1">תאריך שליחה</label>
            <input
              id="sent-date"
              type="date"
              max={todayIsoDate()}
              value={sentToBank.sentOn}
              onChange={(e) => setSentToBank(s => ({ ...s, sentOn: e.target.value }))}
              className="w-full h-11 px-3 rounded-lg border border-input bg-background text-foreground text-sm mb-3"
            />
            <label htmlFor="sent-method" className="block text-sm font-medium text-foreground mb-1">דרך שליחה</label>
            <select
              id="sent-method"
              value={sentToBank.method}
              onChange={(e) => setSentToBank(s => ({ ...s, method: e.target.value as SentToBankInput["method"] }))}
              className="w-full h-11 px-3 rounded-lg border border-input bg-background text-foreground text-sm mb-4"
            >
              <option value="">בחרו דרך שליחה</option>
              {SEND_TO_BANK_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
            {sentToBankError && <p role="alert" className="text-sm text-destructive mb-3">{sentToBankError}</p>}
            <div className="flex gap-3">
              <Button variant="cta" onClick={confirmSentToBank} disabled={sentToBankBusy} className="flex-1">
                {sentToBankBusy ? "שומר..." : "שמירה ביומן"}
              </Button>
              <Button variant="outline" onClick={() => setShowSentToBank(false)} disabled={sentToBankBusy}>
                ביטול
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}

function InfoRow({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <Icon size={16} className="text-muted-foreground shrink-0" />
      <div>
        <span className="text-xs text-muted-foreground">{label}</span>
        <div className="text-sm font-medium text-foreground">{value}</div>
      </div>
    </div>
  );
}

function SLAIndicator({ startedAt, dueAt, createdAt, status }: { startedAt: string | null; dueAt: string | null; createdAt: string; status: CaseStatus }) {
  const isCompleted = status === "ClosedWon" || status === "ClosedLost";

  if (dueAt && startedAt) {
    const total = new Date(dueAt).getTime() - new Date(startedAt).getTime();
    const elapsed = Date.now() - new Date(startedAt).getTime();
    const pct = isCompleted ? 100 : Math.min(100, (elapsed / total) * 100);
    const hoursLeft = Math.max(0, Math.round((new Date(dueAt).getTime() - Date.now()) / (1000 * 60 * 60)));

    const barColor = isCompleted ? "bg-success" : pct > 90 ? "bg-destructive" : pct > 75 ? "bg-warning" : "bg-gold";

    return (
      <div>
        <div className="flex justify-between text-xs mb-2">
          <span className="text-muted-foreground">{isCompleted ? "הושלם" : `${hoursLeft} שעות נותרו`}</span>
          <span className="text-muted-foreground">72 שעות</span>
        </div>
        <div className="w-full h-3 bg-muted rounded-full overflow-hidden">
          <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
        {!isCompleted && pct > 90 && (
          <p className="text-xs text-destructive mt-2 font-semibold">️ חריגה מ-SLA!</p>
        )}
      </div>
    );
  }

  // Fallback: no SLA started yet
  const hours = Math.round((Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60));
  return (
    <div className="text-sm text-muted-foreground">
      SLA טרם התחיל • תיק נפתח לפני {hours < 24 ? `${hours} שעות` : `${Math.floor(hours / 24)} ימים`}
    </div>
  );
}
