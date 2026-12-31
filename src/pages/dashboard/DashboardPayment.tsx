import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useDashboardCase } from "@/hooks/useDashboardCase";
import { supabase } from "@/integrations/supabase/client";
import { countMissingDocs } from "@/lib/docsComplete";
import { trackOnce } from "@/lib/analytics";
import ServiceDisclosure from "@/components/ServiceDisclosure";
import { paymentErrorMessage, readFunctionError } from "@/lib/functionErrors";
import { buildReturnMessage, readReturnMessage } from "@/lib/paymentFrame";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Zap, Shield, CheckCircle2, Loader2, FileUp, XCircle, Hourglass, Phone } from "lucide-react";


export default function DashboardPayment() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { caseId, caseType, intakeData, intakeComplete, loading, staffMode, paymentChoices, paymentCaseMissing } = useDashboardCase();
  const [linkCopied, setLinkCopied] = useState(false);
  const [docsComplete, setDocsComplete] = useState(false);
  const [missingDocs, setMissingDocs] = useState(0);
  const [caseStatus, setCaseStatus] = useState<string | null>(null);
  const [paymentSucceeded, setPaymentSucceeded] = useState(false);

  // Cardcom redirects back with ?paid=1 (success) or ?paid=0 (failure)
  const urlPaid = searchParams.get("paid");
  // The result reported by our return page inside the payment iframe. It only starts a server check.
  const [framePaid, setFramePaid] = useState<"1" | "0" | null>(null);
  const paidParam = urlPaid ?? framePaid;
  const insideFrame = typeof window !== "undefined" && window.self !== window.top;
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [frameLoading, setFrameLoading] = useState(true);
  const [showPayFrame, setShowPayFrame] = useState(false);
  const [payUrl, setPayUrl] = useState<string | null>(null);
  const [creatingPayment, setCreatingPayment] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // Billing details for the invoice — prefillable from the borrower questionnaire
  const personal = (intakeData as any)?.personal ?? {};
  const borrower = personal.borrower1 ?? {};
  type Billing = { firstName: string; lastName: string; invoiceName: string; phone: string; email: string; taxId: string };
  const [billing, setBilling] = useState<Billing>({ firstName: "", lastName: "", invoiceName: "", phone: "", email: "", taxId: "" });
  const [billingErrors, setBillingErrors] = useState<Partial<Record<keyof Billing, string>>>({});
  const touchedRef = useRef<Set<keyof Billing>>(new Set());
  // Prefill from the case form, then (client only, never staff) the signed-in account profile.
  // Fields the user already edited are never overwritten.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const fromCase: Partial<Billing> = {
        firstName: String(borrower.firstName ?? "").trim(),
        lastName: String(borrower.lastName ?? "").trim(),
        phone: String(borrower.phone ?? "").trim(),
        email: String(borrower.email ?? "").trim(),
        taxId: String(borrower.idNumber ?? borrower.id ?? "").replace(/\D/g, "").slice(0, 9),
      };
      let fromProfile: Partial<Billing> = {};
      if (!staffMode) {
        const { data: u } = await supabase.auth.getUser();
        if (u?.user) {
          const { data: prof } = await supabase.from("profiles").select("first_name,last_name,phone,email").eq("user_id", u.user.id).maybeSingle();
          fromProfile = { firstName: prof?.first_name ?? "", lastName: prof?.last_name ?? "", phone: prof?.phone ?? "", email: prof?.email || u.user.email || "" };
        }
      }
      if (cancelled) return;
      setBilling((prev) => {
        const next = { ...prev };
        (Object.keys(next) as (keyof Billing)[]).forEach((k) => {
          if (touchedRef.current.has(k) || next[k]) return;
          next[k] = String(fromCase[k] || fromProfile[k] || "");
        });
        if (!touchedRef.current.has("invoiceName") && !prev.invoiceName) next.invoiceName = [next.firstName, next.lastName].filter(Boolean).join(" ");
        return next;
      });
    })();
    return () => { cancelled = true; };
  }, [borrower.firstName, borrower.lastName, borrower.phone, borrower.email, borrower.idNumber, borrower.id, staffMode]);
  const setField = (k: keyof Billing, v: string) => {
    touchedRef.current.add(k);
    setBilling((b) => ({ ...b, [k]: v }));
    setBillingErrors((e) => ({ ...e, [k]: undefined }));
  };
  const validateBilling = () => {
    const e: Partial<Record<keyof Billing, string>> = {};
    if (!billing.firstName.trim()) e.firstName = "חובה";
    if (!billing.lastName.trim()) e.lastName = "חובה";
    if (!billing.invoiceName.trim()) e.invoiceName = "חובה";
    if (!/^0\d{8,9}$/.test(billing.phone.replace(/[\s-]/g, ""))) e.phone = "מספר טלפון לא תקין";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(billing.email.trim())) e.email = "כתובת מייל לא תקינה";
    if (billing.taxId && !/^\d{5,9}$/.test(billing.taxId)) e.taxId = "מספר לא תקין";
    setBillingErrors(e);
    return Object.keys(e).length === 0;
  };
  // The payment page URL is created server-side (cardcom-payment-create edge function)
  // so the Cardcom terminal credentials never reach the browser. The client billing
  // details prefill the cardholder fields on the Cardcom page, and up to 4 installments
  // are offered (AdvancedDefinition.MaxNumOfPayments).
  // A ref, not only state: two fast clicks can both run before the disabled state renders.
  const creatingRef = useRef(false);
  const createPaymentPage = useCallback(async () => {
    if (creatingRef.current) return false;
    if (!validateBilling()) return false;
    creatingRef.current = true;
    setCreatingPayment(true);
    setPayError(null);
    try {
      const { data, error } = await supabase.functions.invoke("cardcom-payment-create", {
        body: {
          caseId,
          origin: window.location.origin,
          billing: {
            firstName: billing.firstName.trim(),
            lastName: billing.lastName.trim(),
            invoiceName: billing.invoiceName.trim(),
            email: billing.email.trim(),
            phone: billing.phone.replace(/[\s-]/g, ""),
            taxId: billing.taxId.trim(),
          },
        },
      });
      if (error || !data?.url) {
        const failure = error ? await readFunctionError(error) : {};
        if (failure.code === "already_paid") setPaymentSucceeded(true);
        // An earlier page for this case may already be charged: check its status instead of opening another.
        if (failure.code === "payment_pending_verification") { setFramePaid("1"); return false; }
        setPayError(paymentErrorMessage(failure));
        return false;
      }
      setPayUrl(String(data.url));
      setFrameLoading(true);
      return true;
    } catch {
      setPayError(paymentErrorMessage({}));
      return false;
    } finally {
      creatingRef.current = false;
      setCreatingPayment(false);
    }
  }, [caseId, billing]);
  // Link the client opens on their own device (after signing in) to pay for this case.
  const clientPayLink = `${window.location.origin}/dashboard/payment?caseId=${caseId}`;
  const clientPhone = String(borrower.phone || "").replace(/\D/g, "").replace(/^0/, "972");
  const waLink = `https://wa.me/${clientPhone}?text=${encodeURIComponent(`שלום${borrower.firstName ? " " + borrower.firstName : ""}, זה הקישור לתשלום עבור התיק שלך ב-EASY MORTE (₪3,450): ${clientPayLink}`)}`;

  // Cardcom sends the client back to this page inside the payment iframe. Tell the payment step around it
  // (same origin only) and let it check the result; fall back to moving the whole window.
  useEffect(() => {
    if (!urlPaid || !insideFrame) return;
    const msg = buildReturnMessage(urlPaid, searchParams.get("caseId"));
    try {
      if (msg && window.parent.location.origin === window.location.origin) {
        window.parent.postMessage(msg, window.location.origin);
        return;
      }
    } catch { /* cross-origin parent */ }
    try { if (window.top) window.top.location.href = window.location.href; } catch { /* cross-origin guard */ }
  }, [urlPaid, insideFrame, searchParams]);

  // The payment step listens only to its own iframe, from its own origin, about this case.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const paid = readReturnMessage(event, { origin: window.location.origin, frame: frameRef.current?.contentWindow, caseId });
      if (!paid) return;
      setShowPayFrame(false);
      setPayUrl(null);
      setFramePaid(paid);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [caseId]);

  // Fetch the case's payment status
  useEffect(() => {
    if (!caseId) return;
    const fetchStatus = async () => {
      const { data } = await supabase
        .from("cases")
        .select("status, payment_succeeded")
        .eq("id", caseId)
        .single();
      if (data) {
        setCaseStatus(data.status);
        setPaymentSucceeded(!!data.payment_succeeded);
        // Counted only when the database confirms the payment, on the visit right after paying, once per case.
        if (data.payment_succeeded && paidParam === "1" && !staffMode) trackOnce("payment_confirmed", caseId, { case_type: caseType });
      }
    };
    fetchStatus();
    // Poll briefly after returning from Tranzila so the notify webhook can land
    if (paidParam === "1") {
      const poll = setInterval(fetchStatus, 3000);
      const stop = setTimeout(() => clearInterval(poll), 30000);
      return () => { clearInterval(poll); clearTimeout(stop); };
    }
  }, [caseId, paidParam, staffMode, caseType]);

  // A retry after a failed attempt starts from the form again.
  const retryPayment = async () => {
    if (await createPaymentPage()) { setFramePaid(null); setShowPayFrame(true); navigate(`/dashboard/payment?caseId=${caseId}`); }
  };

  // Check required documents status (verified, in expert review, or deferred by the client)
  useEffect(() => {
    if (!caseId) return;
    const checkDocs = async () => {
      const missing = await countMissingDocs(caseId, caseType, { deferredCountsAsComplete: false, reviewCountsAsComplete: false });
      setMissingDocs(missing);
      setDocsComplete(missing === 0);
      if (missing === 0 && !staffMode) trackOnce("docs_complete", caseId, { case_type: caseType });
    };
    checkDocs();
  }, [caseId, caseType, staffMode]);

  // A case can be paid before intake; completing intake and documents still gates professional review.
  const paymentReady = Boolean(caseId);

  if (urlPaid && insideFrame) {
    return <div className="flex flex-col items-center gap-3 py-16 text-sm text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin text-primary" />מעדכנים את סטטוס התשלום...</div>;
  }
  if (loading) return <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  if (!caseId && paymentChoices && paymentChoices.length > 1) {
    return (
      <div className="space-y-4 max-w-lg mx-auto text-right">
        <h2 className="font-display text-2xl font-bold text-foreground">בחרו את התיק לתשלום</h2>
        <p className="text-sm text-muted-foreground">יש כמה תיקים שממתינים לתשלום. בחרו לאיזה תיק לשלם.</p>
        <div className="space-y-3">
          {paymentChoices.map((c) => (
            <Button key={c.id} variant="outline" className="w-full h-auto min-h-12 whitespace-normal justify-between" onClick={() => navigate(`/dashboard/payment?caseId=${c.id}`)}>
              <span className="font-bold">{c.case_number || "תיק"}</span>
              <span className="text-muted-foreground">{c.case_type === "refi" ? "מחזור" : "משכנתא חדשה"}</span>
            </Button>
          ))}
        </div>
      </div>
    );
  }

  if (!caseId && paymentCaseMissing) {
    return (
      <div className="space-y-4 max-w-lg mx-auto text-center">
        <h2 className="font-display text-2xl font-bold text-foreground">אין תיק שממתין לתשלום</h2>
        <p className="text-sm text-muted-foreground">אפשר להמשיך למלא תיק קיים, או לפתוח תיק חדש מהאזור האישי.</p>
        <Button variant="cta" onClick={() => navigate("/my-cases")}>לאזור האישי</Button>
      </div>
    );
  }

  // Payment status: confirmed (webhook landed), failed (Tranzila returned paid=0), pending (paid=1 but not yet confirmed)
  const paymentState: "confirmed" | "failed" | "pending" | null = paymentSucceeded
    ? "confirmed"
    : paidParam === "0"
      ? "failed"
      : paidParam === "1"
        ? "pending"
        : null;

  // Confirmed payment screen
  if (paymentState === "confirmed") {
    return (
      <div className="space-y-6 max-w-lg mx-auto text-center">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
          <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={44} className="text-primary" />
          </div>
          <h2 className="font-display text-2xl font-bold text-foreground">התשלום אושר בהצלחה</h2>
          <p className="text-sm text-muted-foreground mt-2">
            {docsComplete && intakeComplete
              ? "התיק שלך מלא והתשלום התקבל. חלון הטיפול של עד 72 שעות מתחיל עכשיו."
              : "התשלום התקבל ונשמר. אפשר להשלים את הפרטים והמסמכים בהמשך או בעזרת הצוות בטלפון. חלון הטיפול של עד 72 שעות מתחיל רק כשהתיק מלא."}
          </p>
        </motion.div>
        <Card className="border-primary/30">
          <CardContent className="p-5 space-y-3 text-right">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">סכום ששולם</span>
              <span className="font-bold text-foreground">₪3,450</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">סטטוס תיק</span>
              <Badge variant="default">{docsComplete && intakeComplete ? "מוכן לניתוח" : "שולם · ממתין להשלמת התיק"}</Badge>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">אישור תשלום</span>
              <span className="text-primary font-medium">נשלח אליך במייל</span>
            </div>
          </CardContent>
        </Card>
        {!docsComplete && (
          <Button variant="cta" size="lg" className="w-full" onClick={() => navigate("/dashboard/documents")}>
            <FileUp size={18} />
            השלמת מסמכים והפעלת 72 השעות
          </Button>
        )}
        <Button variant={docsComplete ? "cta" : "outline"} size="lg" className="w-full" onClick={() => navigate("/dashboard")}>
          מעבר לאזור האישי
        </Button>
      </div>
    );
  }

  // Failed payment screen
  if (paymentState === "failed") {
    return (
      <div className="space-y-6 max-w-lg mx-auto text-center">
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }}>
          <div className="w-20 h-20 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-4">
            <XCircle size={44} className="text-destructive" />
          </div>
          <h2 className="font-display text-2xl font-bold text-foreground">התשלום לא הושלם</h2>
          <p className="text-sm text-muted-foreground mt-2">
            העסקה לא אושרה או בוטלה. לא חויבת, וניתן לנסות שוב בכל עת.
          </p>
        </motion.div>
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-foreground">
          שימו לב: עד לקבלת התשלום הבקשה לא תאובחן ולא תועבר לניתוח.
        </div>
        <div className="flex flex-col gap-3">
          <Button
            variant="cta"
            size="lg"
            className="w-full"
            disabled={!paymentReady || creatingPayment}
            onClick={retryPayment}
          >
            {creatingPayment ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
            נסה שוב לשלם ₪3,450
          </Button>
          {payError && <p className="text-xs text-destructive text-center" role="alert">{payError}</p>}
          <Button variant="outline" className="w-full" onClick={() => navigate("/dashboard")}>
            ← חזרה לדשבורד
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-lg mx-auto">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
        <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-4">
          <Zap size={32} className="text-primary" />
        </div>
        <h2 className="font-display text-2xl font-bold text-foreground">פתיחת תיק לניתוח תוך 72 שעות</h2>
        <p className="text-sm text-muted-foreground mt-2">
          צוות המומחים שלנו יבנה עבורך תמהיל אופטימלי
        </p>
      </motion.div>

      {staffMode && (
        <Card className="border-primary/40">
          <CardContent className="p-4 space-y-3 text-right">
            <p className="text-sm font-bold text-foreground">תשלום טלפוני (מנהל)</p>
            <p className="text-xs text-muted-foreground">אפשר להקליד את פרטי הכרטיס שהלקוח מקריא בטופס המאובטח למטה. הפרטים לא נשמרים אצלנו. אפשר גם לשלוח ללקוח קישור לתשלום עצמי.</p>
            <div className="flex flex-wrap gap-2">
              {clientPhone.length >= 11 && (
                <Button size="sm" variant="outline" asChild>
                  <a href={waLink} target="_blank" rel="noopener noreferrer">שליחת קישור בוואטסאפ</a>
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => { navigator.clipboard.writeText(clientPayLink); setLinkCopied(true); }}>
                {linkCopied ? "הקישור הועתק" : "העתקת קישור לתשלום"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Pending confirmation banner — Tranzila returned success, waiting for webhook */}
      {paymentState === "pending" && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="border-primary/40 bg-primary/5">
            <CardContent className="p-4 flex items-center gap-3">
              <Hourglass size={22} className="text-primary shrink-0 animate-pulse" />
              <div className="text-right">
                <p className="text-sm font-bold text-foreground">בודקים את התשלום מול Cardcom</p>
                <p className="text-xs text-muted-foreground">
                  התשלום נחשב שהתקבל רק אחרי אישור מ־Cardcom. העמוד יתעדכן לבד בתוך כמה שניות, ואין צורך לשלם שוב.
                </p>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm text-foreground text-center font-medium">
        שימו לב: עד לקבלת התשלום הבקשה לא תאובחן ולא תועבר לניתוח.
      </div>

      {/* Features */}
      <div className="space-y-3">
        {[
          { icon: CheckCircle2, text: "ניתוח מלא של כל מסלולי המשכנתא" },
          { icon: CheckCircle2, text: "בניית 3 תמהילים מותאמים אישית" },
          { icon: CheckCircle2, text: "דוח מפורט עם השוואה לשוק" },
          { icon: Shield, text: "ליווי עד לחתימה בבנק" },
        ].map((f, i) => (
          <div key={i} className="flex items-center gap-3 text-sm">
            <f.icon size={16} className="text-primary shrink-0" />
            <span className="text-muted-foreground">{f.text}</span>
          </div>
        ))}
      </div>

      {!docsComplete && intakeComplete && (
        <Card className="border-primary/25 bg-primary/5">
          <CardContent className="p-4 text-right">
            <p className="text-sm font-bold text-foreground">אפשר לשלם עכשיו ולא לאבד את התהליך</p>
            <p className="text-xs text-muted-foreground mt-1">
              חסרים כרגע {missingDocs} מסמכי חובה. התשלום ישמור את פתיחת התיק, ואפשר לחזור ולהעלות אותם מהאזור האישי. ה־72 שעות יתחילו רק לאחר השלמת המסמכים.
            </p>
          </CardContent>
        </Card>
      )}

      {!intakeComplete && (
        <p className="text-sm text-muted-foreground text-center">
          אפשר לשלם עכשיו ולהשלים את הפרטים והמסמכים בהמשך, גם בשיחה עם הצוות. עד 72 שעות לבדיקת התיק מתחילות רק לאחר השלמת התיק ואישור התשלום.
        </p>
      )}

      {/* Price + CTA */}
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
        <Card className="border-primary/30 shadow-[var(--shadow-gold)]">
          <CardContent className="p-6 text-center">
            <div className="mb-4">
              <span className="text-3xl font-display font-black text-foreground">₪3,450</span>
              <span className="text-xs text-muted-foreground block mt-1">כולל מע"מ · החלוקה לתשלומים נבחרת בטופס המאובטח, לפי האפשרויות שמוצגות בו</span>
            </div>
            <ServiceDisclosure className="mb-4 rounded-lg bg-muted/50 p-3 text-right text-muted-foreground" />
            {paymentState === "pending" ? (
              <p className="text-sm text-muted-foreground" role="status">
                בזמן הבדיקה טופס התשלום לא מוצג, כדי שלא תשלמו פעמיים. אם העמוד לא התעדכן בתוך דקה, רעננו אותו או התקשרו ל־055-996-1997.
              </p>
            ) : paymentReady ? (
              <>
                {showPayFrame && payUrl ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground text-right">
                      <span>חשבונית על שם: <b className="text-foreground">{billing.invoiceName}</b></span>
                      <button type="button" className="text-primary underline underline-offset-4" onClick={() => { setShowPayFrame(false); setPayUrl(null); }}>עריכת פרטים</button>
                    </div>
                    <div className="relative">
                      {frameLoading && (
                        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-xl bg-background/90 text-sm text-muted-foreground" role="status">
                          <Loader2 className="h-6 w-6 animate-spin text-primary" />
                          טוענים את טופס התשלום המאובטח...
                        </div>
                      )}
                      <iframe
                        ref={frameRef}
                        title="טופס תשלום מאובטח של Cardcom"
                        src={payUrl}
                        onLoad={() => setFrameLoading(false)}
                        className="block w-full h-[560px] sm:h-[520px] rounded-xl border border-border bg-background mb-16 md:mb-0"
                        allow="payment"
                      />
                    </div>
                    <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
                      <Shield size={14} className="text-primary" aria-hidden />
                      פרטי הכרטיס מוזנים בטופס של Cardcom ולא מגיעים לשרתים שלנו.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
                      <button type="button" className="text-primary underline underline-offset-4" disabled={creatingPayment} onClick={retryPayment}>
                        הטופס פג תוקף? פתחו טופס חדש
                      </button>
                      <a href={payUrl} target="_blank" rel="noopener noreferrer" className="text-muted-foreground underline underline-offset-4">
                        הטופס לא נטען? פתחו בחלון חדש
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 text-right">
                    <fieldset className="space-y-3 text-right">
                      <legend className="text-sm font-bold text-foreground mb-1">פרטים לחשבונית</legend>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {([
                          ["firstName", "שם פרטי", "text", "given-name"],
                          ["lastName", "שם משפחה", "text", "family-name"],
                          ["invoiceName", "שם על החשבונית", "text", "name"],
                          ["phone", "טלפון", "tel", "tel"],
                          ["email", "מייל", "email", "email"],
                          ["taxId", "ת.ז / ח.פ (לא חובה)", "text", "off"],
                        ] as const).map(([k, label, type, ac]) => (
                          <div key={k} className={k === "invoiceName" || k === "email" ? "sm:col-span-2 space-y-1" : "space-y-1"}>
                            <Label htmlFor={`bill-${k}`} className="text-xs">{label}</Label>
                            <Input
                              id={`bill-${k}`}
                              type={type}
                              autoComplete={ac}
                              inputMode={k === "phone" || k === "taxId" ? "numeric" : undefined}
                              dir={k === "email" || k === "phone" || k === "taxId" ? "ltr" : "rtl"}
                              className={`${k === "email" || k === "phone" || k === "taxId" ? "text-right" : ""} ${billingErrors[k] ? "border-destructive" : ""}`}
                              value={billing[k]}
                              maxLength={k === "taxId" ? 9 : k === "email" ? 120 : 80}
                              aria-invalid={!!billingErrors[k]}
                              onChange={(e) => setField(k, k === "taxId" ? e.target.value.replace(/\D/g, "") : e.target.value)}
                            />
                            {billingErrors[k] && <p className="text-xs text-destructive" role="alert">{billingErrors[k]}</p>}
                          </div>
                        ))}
                      </div>
                      <p className="text-[11px] text-muted-foreground">החשבונית תישלח למייל שהוזן. בשלב הבא מזינים רק את פרטי הכרטיס, ובוחרים מספר תשלומים מתוך האפשרויות שהטופס מציג.</p>
                    </fieldset>
                    <div className="flex flex-col sm:flex-row gap-3">
                    <Button
                      variant="cta"
                      size="lg"
                      className="w-full sm:flex-1 h-auto min-h-12 whitespace-normal text-base"
                      disabled={!paymentReady || creatingPayment}
                      onClick={async () => {
                        if (await createPaymentPage()) { setShowPayFrame(true); navigate(`/dashboard/payment?caseId=${caseId}`); }
                      }}
                    >
                      {creatingPayment ? <Loader2 size={18} className="animate-spin" /> : <Zap size={18} />}
                      לתשלום ₪3,450
                    </Button>
                    <Button variant="outline" size="lg" className="w-full sm:flex-1 h-auto min-h-12 whitespace-normal" asChild>
                      <a
                        href={`https://wa.me/972559961997?text=${encodeURIComponent("שלום, אשמח לשוחח טלפונית עם יועץ")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Phone size={18} className="shrink-0" />
                        אשמח לשוחח טלפונית עם יועץ
                      </a>
                    </Button>
                    </div>
                    {payError && (
                      <p className="text-xs text-destructive text-center" role="alert">{payError}</p>
                    )}
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground mt-3">תשלום מאובטח · פרטי הכרטיס אינם נשמרים ב-EASY MORTE</p>
              </>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">התיק עדיין נטען. אפשר לנסות שוב בעוד רגע.</p>
              </>
            )}
          </CardContent>
        </Card>
      </motion.div>

      <Button variant="outline" className="w-full" onClick={() => navigate("/dashboard")}>
        ← חזרה לדשבורד
      </Button>
    </div>
  );
}
