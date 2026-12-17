import { useIntakeValidation } from "./useIntakeValidation";
import { useStepAutosave } from "./IntakeAutosave";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { mortgageRequestSchema } from "@/types/intake";
import { z } from "zod";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type MortgageRequestData = z.infer<typeof mortgageRequestSchema>;

interface Props {
  defaultValues: Partial<MortgageRequestData>;
  suggestedAmount?: number;
  suggestedMaxPayment?: number;
  previousPreferences?: { mainGoal?: string; riskLevel?: "low" | "medium" | "high" };
  onNext: (data: MortgageRequestData) => void;
  onBack: () => void;
  saving: boolean;
}

export function mortgageRequestDefaults(defaultValues: Partial<MortgageRequestData>, suggestedAmount = 0, suggestedMaxPayment = 0, previousPreferences: Props["previousPreferences"] = {}): Partial<MortgageRequestData> {
  const positive = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0;
  const goals = ["lower_payment", "total_savings", "stability", "combined"];
  return {
    ...defaultValues,
    requestedAmount: positive(defaultValues.requestedAmount) ? defaultValues.requestedAmount : suggestedAmount || undefined,
    maxPayment: positive(defaultValues.maxPayment) ? defaultValues.maxPayment : suggestedMaxPayment || undefined,
    goal: defaultValues.goal || (goals.includes(previousPreferences.mainGoal || "") ? previousPreferences.mainGoal as MortgageRequestData["goal"] : undefined),
    riskLevel: defaultValues.riskLevel || previousPreferences.riskLevel,
  };
}

const goalLabels: Record<string, string> = { lower_payment: "החזר חודשי נמוך", total_savings: "חיסכון בעלות הכוללת", stability: "יציבות", combined: "שילוב" };

export default function StepMortgageRequest({ defaultValues, suggestedAmount = 0, suggestedMaxPayment = 0, previousPreferences, onNext, onBack, saving }: Props) {
  const initial = mortgageRequestDefaults(defaultValues, suggestedAmount, suggestedMaxPayment, previousPreferences);
  const { register, handleSubmit, watch, formState: { errors } } = useForm<MortgageRequestData>({
    resolver: zodResolver(mortgageRequestSchema),
    defaultValues: initial,
  });
  const values = watch();
  useStepAutosave("mortgage_request", watch);

  const { formRef, onInvalid, validationAlert } = useIntakeValidation(errors);

  return (
    <motion.form ref={formRef} noValidate onSubmit={handleSubmit(onNext, onInvalid)} className="space-y-6 [&_[aria-invalid=true]]:border-destructive [&_[aria-invalid=true]]:ring-2 [&_[aria-invalid=true]]:ring-destructive/30" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }}>
      {validationAlert}
      <div>
        <h2 className="font-display text-xl font-bold text-foreground">המשכנתא המבוקשת</h2>
        <p className="text-sm text-muted-foreground">הפרטים שכבר מסרתם מופיעים כאן. אין צורך למלא אותם שוב — אפשר להמשיך או לעדכן לפי הצורך.</p>
      </div>

      <dl className="grid gap-4 rounded-xl border border-border bg-muted/30 p-5 sm:grid-cols-2">
        <div><dt className="text-sm text-muted-foreground">סכום המשכנתא</dt><dd className="text-xl font-bold text-primary">{values.requestedAmount ? `₪${Number(values.requestedAmount).toLocaleString()}` : "יש להשלים סכום משכנתא"}</dd></div>
        <div><dt className="text-sm text-muted-foreground">החזר חודשי מקסימלי</dt><dd className="text-xl font-bold">{values.maxPayment ? `₪${Number(values.maxPayment).toLocaleString()}` : "לא הוגדר"}</dd></div>
        {values.goal && <div><dt className="text-sm text-muted-foreground">המטרה המרכזית</dt><dd className="font-semibold">{goalLabels[values.goal]}</dd></div>}
        {values.desiredYears && <div><dt className="text-sm text-muted-foreground">תקופה רצויה</dt><dd className="font-semibold">{values.desiredYears} שנים</dd></div>}
      </dl>
      <details className="rounded-xl border border-border p-4" open={!initial.requestedAmount || undefined}>
      <summary className="cursor-pointer font-semibold text-primary">עדכון סכומים והעדפות (לפי הצורך)</summary>
      <p className="mt-3 text-sm text-muted-foreground">רק סכום המשכנתא נדרש להמשך. ההחזר הרצוי והתקופה הם פרטים נוספים שאפשר להשאיר ריקים.</p>
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="סכום משכנתא מבוקש (₪) *" error={errors.requestedAmount?.message}>
          <Input {...register("requestedAmount", { valueAsNumber: true })} type="number" dir="ltr" />
        </Field>
        <Field label="החזר חודשי רצוי (₪)">
          <Input {...register("desiredPayment", { setValueAs: (v) => v === "" ? undefined : Number(v) })} type="number" dir="ltr" />
        </Field>
        <Field label="החזר חודשי מקסימלי (₪)">
          <Input {...register("maxPayment", { setValueAs: (v) => v === "" ? undefined : Number(v) })} type="number" dir="ltr" />
        </Field>
        <Field label="תקופה רצויה בשנים">
          <Input {...register("desiredYears", { setValueAs: (v) => v === "" ? undefined : Number(v) })} type="number" min={4} max={30} dir="ltr" />
        </Field>
        <Field label="המטרה המרכזית">
          <select {...register("goal")} className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm">
            <option value="">בחר...</option>
            <option value="lower_payment">החזר חודשי נמוך</option>
            <option value="total_savings">חיסכון בעלות הכוללת</option>
            <option value="stability">יציבות</option>
            <option value="combined">שילוב</option>
          </select>
        </Field>
      </div>

      </details>

      <div className="flex gap-3 pt-4">
        <Button type="button" variant="outline" size="lg" onClick={onBack}>← חזרה</Button>
        <Button type="submit" variant="cta" size="lg" disabled={saving}>{saving ? "שומר..." : "שמור והמשך ←"}</Button>
      </div>
    </motion.form>
  );
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return <div>
    <Label className="text-sm font-medium text-foreground mb-1.5 block">{label}</Label>
    {children}
    {error && <p className="text-xs text-destructive mt-1">{error}</p>}
  </div>;
}
