/** Supabase auth errors arrive in English. Show a Hebrew sentence instead. */
export function hebrewAuthError(message: string | undefined | null): string {
  const raw = (message || "").trim();
  const m = raw.toLowerCase();
  if (!raw) return "משהו השתבש. נסו שוב.";
  if (m.includes("password") && (m.includes("weak") || m.includes("at least") || m.includes("should be") || m.includes("easy to guess") || m.includes("pwned") || m.includes("known"))) {
    return "הסיסמה חלשה מדי. בחרו סיסמה ארוכה יותר שאינה קלה לניחוש";
  }
  if (m.includes("invalid login") || m.includes("invalid credentials")) return "האימייל או הסיסמה אינם נכונים";
  if (m.includes("already registered") || m.includes("already been registered")) return "הכתובת הזו כבר רשומה. אפשר להתחבר";
  if (m.includes("email not confirmed")) return "יש לאמת את כתובת המייל לפני ההתחברות";
  if (m.includes("unable to validate email") || m.includes("invalid email")) return "כתובת המייל אינה תקינה";
  if (/[a-z]/i.test(raw)) return "משהו השתבש. נסו שוב.";
  return raw;
}
