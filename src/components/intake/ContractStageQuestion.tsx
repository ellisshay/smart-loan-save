import { CONTRACT_STAGE_OPTIONS, type ContractStage } from "@/types/intake";

/** New mortgage only: is there a signed purchase contract, or is a pre-approval needed first. */
export default function ContractStageQuestion({ value, onChange, disabled }: {
  value: ContractStage | null;
  onChange: (value: ContractStage) => void;
  disabled?: boolean;
}) {
  const selected = CONTRACT_STAGE_OPTIONS.find((o) => o.value === value);
  return (
    <fieldset className="rounded-xl border border-border bg-card p-4 space-y-3" disabled={disabled}>
      <legend className="px-1 text-sm font-semibold text-foreground">מה המצב עם חוזה הרכישה?</legend>
      <div role="radiogroup" aria-label="מה המצב עם חוזה הרכישה?" className="grid gap-2 sm:grid-cols-2">
        {CONTRACT_STAGE_OPTIONS.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(o.value)}
              className={`min-h-11 rounded-lg border px-3 py-2 text-sm text-right transition-colors ${active ? "border-primary bg-primary/10 text-primary font-semibold" : "border-border bg-background text-foreground hover:bg-muted"}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        {selected ? selected.hint : "בחרו כדי שנדע אם חוזה הרכישה הוא מסמך חובה בתיק שלכם. עד שתבחרו, הוא נשאר ברשימת מסמכי החובה."}
      </p>
    </fieldset>
  );
}
