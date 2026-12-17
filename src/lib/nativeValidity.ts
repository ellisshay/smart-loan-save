function messageFor(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): string {
  const v = el.validity;
  if (v.valueMissing) return "נא למלא את השדה";
  if (v.typeMismatch && el instanceof HTMLInputElement && el.type === "email") return "נא להזין כתובת מייל תקינה";
  if (v.typeMismatch) return "הערך אינו בפורמט הנכון";
  if (v.tooShort && el instanceof HTMLInputElement && el.type === "password") return "הסיסמה קצרה מדי. בחרו סיסמה ארוכה יותר";
  if (v.tooShort) return "הערך קצר מדי";
  if (v.tooLong) return "הערך ארוך מדי";
  if (v.patternMismatch || v.badInput || v.rangeUnderflow || v.rangeOverflow) return "הערך אינו תקין";
  return "נא לבדוק את השדה";
}

function isField(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement {
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
}

function apply(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
  el.setCustomValidity("");
  if (!el.validity.valid) el.setCustomValidity(messageFor(el));
}

function prepare(form: HTMLFormElement | null) {
  if (!form || form.noValidate) return;
  form.querySelectorAll("input, textarea, select").forEach((node) => {
    if (isField(node)) apply(node);
  });
}

/** Browser required-field bubbles are English by default. Set Hebrew before the check runs. */
export function installHebrewNativeValidity() {
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const button = target.closest("button, input[type='submit']");
    if (!button) return;
    prepare(button.closest("form"));
  }, true);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    prepare(target.closest("form"));
  }, true);
  document.addEventListener("input", (event) => {
    if (isField(event.target)) event.target.setCustomValidity("");
  }, true);
}
