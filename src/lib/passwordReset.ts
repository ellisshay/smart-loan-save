// Rules and wording for password recovery, shared by the sign-in screen and the reset screen.

export const MIN_PASSWORD_LENGTH = 8;

/** Shown after every request, whether or not the address has an account, so accounts cannot be probed. */
export const RESET_REQUESTED_MESSAGE =
  "אם הכתובת רשומה אצלנו, נשלח אליה עכשיו מייל עם קישור לבחירת סיסמה חדשה. כדאי לבדוק גם בתיקיית הספאם.";

export function newPasswordError(password: string, confirm: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return `הסיסמה צריכה להכיל לפחות ${MIN_PASSWORD_LENGTH} תווים`;
  if (password !== confirm) return "שתי הסיסמאות אינן זהות";
  return null;
}

/** True when the address bar shows that the recovery link was rejected (expired or already used). */
export function recoveryLinkFailed(hash: string, search: string) {
  const params = new URLSearchParams(`${hash.replace(/^#/, "")}&${search.replace(/^\?/, "")}`);
  return Boolean(params.get("error") || params.get("error_code"));
}

/** True when the address bar belongs to a recovery link that is still being exchanged for a session. */
export function isRecoveryLink(hash: string, search: string) {
  const params = new URLSearchParams(`${hash.replace(/^#/, "")}&${search.replace(/^\?/, "")}`);
  return params.get("type") === "recovery" || Boolean(params.get("code")) || Boolean(params.get("access_token"));
}

export function resetRequestError(message: string | undefined | null): string {
  const m = String(message || "").toLowerCase();
  if (m.includes("rate") || m.includes("seconds") || m.includes("too many")) {
    return "נשלחו כמה בקשות ברצף. המתינו כמה דקות ונסו שוב.";
  }
  return "לא הצלחנו לשלוח את המייל כרגע. נסו שוב בעוד כמה דקות או פנו אלינו ב־055-996-1997.";
}

// Read once when the app loads, before the sign-in library consumes the link and clears the address bar.
const arrivedByRecoveryLink = typeof window !== "undefined" &&
  window.location.pathname === "/reset-password" && isRecoveryLink(window.location.hash, window.location.search);

/** Only a visit that started from the recovery email may choose a new password without the old one. */
export const cameFromRecoveryLink = () => arrivedByRecoveryLink;
