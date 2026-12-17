import { Check, ChevronDown, Cloud } from "lucide-react";
import type { IntakeStep } from "@/types/intake";

interface Props {
  steps: IntakeStep[];
  currentStep: number;
  completedSteps: string[];
  onStepClick: (step: number) => void;
}

export default function IntakeProgressBar({ steps, currentStep, completedSteps, onStepClick }: Props) {
  const current = steps[currentStep];
  const next = steps[currentStep + 1];
  const progress = Math.round((completedSteps.length / Math.max(steps.length - 1, 1)) * 100);

  return (
    <div className="w-full mb-7 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-primary">שלב {currentStep + 1} מתוך {steps.length}</p>
          <h2 className="mt-1 font-display text-lg font-bold text-foreground">{current?.title}</h2>
          {next && <p className="mt-1 text-xs text-muted-foreground">הבא: {next.title}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <Cloud size={15} className="text-primary" aria-hidden="true" />
          <span>נשמר אוטומטית</span>
        </div>
      </div>

      <div className="relative mt-4 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="התקדמות במילוי התיק" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
        <div
          className="absolute inset-y-0 right-0 rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
          style={{ width: `${progress}%` }}
        />
      </div>

      <p className="mt-3 text-xs text-muted-foreground">כל שלב נשמר במערכת. אפשר לחזור בתוך 72 שעות ולהמשיך בדיוק מאותה נקודה.</p>

      <details className="group mt-3">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-md py-1 text-xs font-semibold text-primary outline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
          <span>כל השלבים ועריכת תשובות</span>
          <ChevronDown size={14} className="transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
        </summary>
        <ol className="mt-3 grid grid-cols-1 gap-1 border-t border-border pt-3 sm:grid-cols-2">
          {steps.map((step, i) => {
            const isCompleted = completedSteps.includes(step.key);
            const isCurrent = i === currentStep;
            return (
              <li key={step.key}>
                <button
                  type="button"
                  onClick={() => onStepClick(i)}
                  aria-current={isCurrent ? "step" : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-right text-sm transition-colors duration-200 hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring ${isCurrent ? "bg-primary/5 font-semibold text-foreground" : "text-muted-foreground"}`}
                >
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${isCompleted ? "bg-success/10 text-success" : isCurrent ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground/60"}`}>
                    {isCompleted ? <Check size={13} aria-hidden="true" /> : i + 1}
                  </span>
                  <span className="flex-1">{step.title}</span>
                  {isCompleted && <span className="text-[11px] text-success">הושלם</span>}
                  {isCurrent && !isCompleted && <span className="text-[11px] text-primary">כאן</span>}
                </button>
              </li>
            );
          })}
        </ol>
      </details>
    </div>
  );
}
