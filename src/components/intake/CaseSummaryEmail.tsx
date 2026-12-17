import { useState } from "react";
import { CheckCircle2, Cloud, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

export const DRAFT_NOTICE = "כל שלב נשמר במערכת. אפשר לחזור בתוך 72 שעות ולהמשיך בדיוק מאותה נקודה.";

interface Props {
  caseId: string | null;
  docs: Array<{ type: string; label: string }>;
}

/** Save notice + "email me everything I entered". The server sends only to the case owner's confirmed address. */
export default function CaseSummaryEmail({ caseId, docs }: Props) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");

  const send = async () => {
    if (!caseId || state === "sending") return;
    setState("sending");
    const { error } = await supabase.functions.invoke("case-summary-email", {
      body: { case_id: caseId, docs: docs.map(({ type, label }) => ({ type, label })) },
    });
    if (!error) {
      setState("sent");
      toast({ title: "הפרטים נשלחו למייל שלך", description: "המייל כולל קישור להמשך מאותה נקודה." });
      return;
    }
    setState("idle");
    const status = (error as { context?: { status?: number } }).context?.status;
    toast({
      title: status === 429 ? "המייל נשלח לפני רגע" : "לא הצלחנו לשלוח את המייל",
      description: status === 429 ? "אפשר לשלוח שוב בעוד דקה."
        : status === 409 ? "כתובת המייל בחשבון עדיין לא אומתה. הפרטים שלך שמורים במערכת."
        : "הפרטים שלך שמורים במערכת. אפשר לנסות שוב בעוד רגע.",
      variant: status === 429 ? undefined : "destructive",
    });
  };

  return (
    <section aria-label="שמירה ושליחת הפרטים למייל" className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <p className="flex items-start gap-2 text-sm text-foreground">
        <Cloud size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <span>{DRAFT_NOTICE}</span>
      </p>
      <Button type="button" variant="outline" className="shrink-0" onClick={send} disabled={!caseId || state === "sending"}>
        {state === "sending" ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : state === "sent" ? <CheckCircle2 size={16} aria-hidden="true" /> : <Mail size={16} aria-hidden="true" />}
        {state === "sending" ? "שולח..." : state === "sent" ? "נשלח. לשלוח שוב" : "שליחת כל הפרטים למייל"}
      </Button>
    </section>
  );
}
