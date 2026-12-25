import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reached from the link at the bottom of a payment reminder. Stopping needs a click, never only a visit. */
export default function ReminderStopPage() {
  const [params] = useSearchParams();
  const token = params.get("t") || "";
  const valid = UUID_RE.test(token);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");

  const stop = async () => {
    setState("busy");
    const { data, error } = await supabase.functions.invoke("reminder-unsubscribe", { body: { token } });
    setState(error || !data?.ok ? "error" : "done");
  };

  return (
    <section className="py-16 md:py-24 bg-background">
      <div className="container max-w-xl space-y-5 text-right">
        <h1 className="font-display text-3xl font-black text-foreground">הפסקת תזכורות</h1>
        {!valid ? (
          <p role="alert" className="text-muted-foreground">הקישור אינו תקין. אפשר לבקש את הפסקת התזכורות גם במייל info@easymorte.co.il או בטלפון 055-996-1997.</p>
        ) : state === "done" ? (
          <div role="status" className="bg-card border border-primary/40 rounded-2xl p-6 space-y-2">
            <h2 className="font-display text-xl font-bold text-foreground">התזכורות הופסקו</h2>
            <p className="text-sm text-muted-foreground">לא נשלח אליכם תזכורות נוספות. התיק והפרטים שמילאתם נשארים שמורים, ואפשר לחזור אליהם בכל עת מהאזור האישי.</p>
            <Button asChild variant="outline"><Link to="/dashboard">לאזור האישי</Link></Button>
          </div>
        ) : (
          <>
            <p className="text-muted-foreground leading-relaxed">
              לחיצה על הכפתור תפסיק את תזכורות המייל על תיק שטרם הושלם או שולם. הודעות על פעולות שביצעתם בתיק, כמו אישור תשלום, ימשיכו להישלח.
            </p>
            {state === "error" && <p role="alert" className="text-sm text-destructive">לא הצלחנו לעדכן כרגע. נסו שוב בעוד רגע, או כתבו לנו ל־info@easymorte.co.il.</p>}
            <Button variant="cta" size="lg" disabled={state === "busy"} onClick={stop}>{state === "busy" ? "מעדכנים..." : "הפסקת התזכורות"}</Button>
          </>
        )}
      </div>
    </section>
  );
}
