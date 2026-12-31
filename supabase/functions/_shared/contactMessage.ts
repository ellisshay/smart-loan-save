// Logic of the contact-message function, kept free of Deno and npm imports so it can be unit tested.
// Order matters: the message is saved first, the email is sent second. A failed email never loses it.

export type ContactInput = {
  request_id: string;
  name: string;
  phone: string;
  email: string;
  message: string;
  source_path: string;
};

export type ContactRow = {
  id: string;
  notify_status: "pending" | "sending" | "sent" | "failed";
  notify_attempts: number;
  name?: string;
  phone?: string;
  email?: string;
  message?: string;
  source_path?: string;
};

function storedContactInput(row: ContactRow, fallback: ContactInput): ContactInput {
  return {
    request_id: fallback.request_id,
    name: typeof row.name === "string" ? row.name : fallback.name,
    phone: typeof row.phone === "string" ? row.phone : fallback.phone,
    email: typeof row.email === "string" ? row.email : fallback.email,
    message: typeof row.message === "string" ? row.message : fallback.message,
    source_path: typeof row.source_path === "string" ? row.source_path : fallback.source_path,
  };
}

function matchesStoredRow(row: ContactRow, input: ContactInput): boolean {
  if (typeof row.name === "string" && row.name !== input.name) return false;
  if (typeof row.phone === "string" && row.phone !== input.phone) return false;
  if (typeof row.email === "string" && row.email.toLowerCase() !== input.email.toLowerCase()) return false;
  if (typeof row.message === "string" && row.message !== input.message) return false;
  if (typeof row.source_path === "string" && row.source_path !== input.source_path) return false;
  return true;
}

export type ContactDeps = {
  /** Row with this request_id, or null. Throws if the database cannot be read. */
  findByRequest(requestId: string): Promise<ContactRow | null>;
  /** Inserts and returns the row, or "duplicate" on a unique violation of request_id. Throws on other errors. */
  insert(input: ContactInput): Promise<ContactRow | "duplicate">;
  /** Messages saved in the last hour from this phone or from this email, whichever is higher. */
  countRecent(phone: string, email: string): Promise<number>;
  /**
   * Atomically claims the right to send the notification. Returns the attempt number when this request won,
   * null when it didn't (already sent, being sent by another request, or out of attempts). Throws on database errors.
   */
  claimNotify(id: string, maxAttempts: number): Promise<number | null>;
  /** Records the outcome of a claimed send. Throws if the row wasn't updated. */
  finishNotify(id: string, patch: { notify_status: "sent" | "failed"; last_error: string | null }): Promise<void>;
  /** Sends the notification to the site's inbox. Throws on failure. */
  notify(input: ContactInput): Promise<void>;
  /**
   * Optional confirmation to the visitor. Called at most once, only for a newly inserted row.
   * Failures must be swallowed by the caller or by this function; they never change the saved result.
   */
  confirm?(input: ContactInput): Promise<void>;
};

export type ContactResult = { status: number; body: { saved: boolean; notified?: boolean; error?: string; message?: string } };

/** The message is saved; these say the notification state could not be read or written. Never reported as fine. */
export type NotifyStateError = "notify_claim_failed" | "notify_state_unavailable" | "notify_state_not_saved";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** At most this many messages an hour from one phone or one email. */
export const MAX_PER_SENDER_PER_HOUR = 3;
export const TOO_MANY_MESSAGE = "נשלחו יותר מדי הודעות, נסו שוב מאוחר יותר";
export const MAX_NOTIFY_ATTEMPTS = 5;

/** Line breaks and other control characters, which could break an email header. */
const hasControl = (v: string) => [...v].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

export function normalizePhone(raw: string) {
  const p = raw.replace(/[^0-9+]/g, "");
  return p.startsWith("+") ? "+" + p.slice(1).replace(/\+/g, "") : p.replace(/\+/g, "");
}

export function validateContact(raw: unknown): { ok: true; data: ContactInput; bot: boolean } | { ok: false; field: string } {
  const r = (raw ?? {}) as Record<string, unknown>;
  const s = (k: string) => (typeof r[k] === "string" ? (r[k] as string).trim() : "");
  const data: ContactInput = {
    request_id: s("request_id"),
    name: s("name"),
    phone: normalizePhone(s("phone")),
    email: s("email").toLowerCase(),
    message: s("message"),
    source_path: s("source_path").slice(0, 200) || "/contact",
  };
  if (!UUID.test(data.request_id)) return { ok: false, field: "request_id" };
  if (data.name.length < 2 || data.name.length > 100 || hasControl(data.name)) return { ok: false, field: "name" };
  if (!/^\+?[0-9]{9,15}$/.test(data.phone)) return { ok: false, field: "phone" };
  if (data.email.length > 160 || !EMAIL.test(data.email) || hasControl(data.email)) return { ok: false, field: "email" };
  if (data.message.length < 2 || data.message.length > 2000) return { ok: false, field: "message" };
  // Hidden field that people never see. Bots that fill it get a normal looking answer and nothing is saved.
  return { ok: true, data, bot: s("website") !== "" };
}

async function tryNotify(deps: ContactDeps, row: ContactRow, input: ContactInput): Promise<{ notified: boolean; error?: NotifyStateError }> {
  if (row.notify_status === "sent") return { notified: true };
  let attempt: number | null;
  try {
    attempt = await deps.claimNotify(row.id, MAX_NOTIFY_ATTEMPTS);
  } catch {
    return { notified: false, error: "notify_claim_failed" };
  }
  if (attempt === null) {
    // Another request holds the claim or already sent it; this one sends nothing.
    try {
      const current = await deps.findByRequest(input.request_id);
      return { notified: current?.notify_status === "sent" };
    } catch {
      return { notified: false, error: "notify_state_unavailable" };
    }
  }
  try {
    await deps.notify(input);
  } catch {
    try {
      await deps.finishNotify(row.id, { notify_status: "failed", last_error: "provider_failed" });
      return { notified: false };
    } catch {
      return { notified: false, error: "notify_state_not_saved" };
    }
  }
  try {
    await deps.finishNotify(row.id, { notify_status: "sent", last_error: null });
    return { notified: true };
  } catch {
    // The email went out but the row still says "sending". Reported, so it isn't mistaken for a clean send.
    return { notified: true, error: "notify_state_not_saved" };
  }
}

export async function handleContact(raw: unknown, deps: ContactDeps): Promise<ContactResult> {
  const v = validateContact(raw);
  if (v.ok === false) return { status: 400, body: { saved: false, error: `invalid_${v.field}` } };
  if (v.bot) return { status: 200, body: { saved: true, notified: true } };
  const input = v.data;
  try {
    // A retry of a message that was already saved: never a second row, and no second email once sent.
    let row = await deps.findByRequest(input.request_id);
    if (row) {
      if (!matchesStoredRow(row, input)) {
        return { status: 409, body: { saved: false, error: "request_id_conflict" } };
      }
    } else {
      if ((await deps.countRecent(input.phone, input.email)) >= MAX_PER_SENDER_PER_HOUR) {
        return { status: 429, body: { saved: false, error: "too_many", message: TOO_MANY_MESSAGE } };
      }
      const inserted = await deps.insert(input);
      // Two requests with the same id at once (double click): the second one finds the first one's row.
      row = inserted === "duplicate" ? await deps.findByRequest(input.request_id) : inserted;
      if (!row) return { status: 500, body: { saved: false, error: "not_saved" } };
      if (inserted === "duplicate" && !matchesStoredRow(row, input)) {
        return { status: 409, body: { saved: false, error: "request_id_conflict" } };
      }
      // Confirm only the first successful insert. Retries of older rows must not send a new confirmation.
      if (inserted !== "duplicate" && deps.confirm) {
        try { await deps.confirm(storedContactInput(row, input)); } catch { /* never break the saved submission */ }
      }
    }
    // From here on the message is saved: notification problems never turn the answer into "not saved".
    const n = await tryNotify(deps, row, storedContactInput(row, input));
    return { status: 200, body: { saved: true, notified: n.notified, ...(n.error ? { error: n.error } : {}) } };
  } catch {
    return { status: 500, body: { saved: false, error: "not_saved" } };
  }
}

const escHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Body of the notification to the site's inbox. Everything the visitor typed is escaped. */
export function contactEmailBody(input: ContactInput) {
  const msg = escHtml(input.message).replace(/\n/g, "<br>");
  return `שם: ${escHtml(input.name)}<br>טלפון: <span dir="ltr">${escHtml(input.phone)}</span><br>אימייל: <span dir="ltr">${escHtml(input.email)}</span><br>עמוד: ${escHtml(input.source_path)}<br><br>${msg}<br><br><small>הפנייה נשמרה בטבלה contact_messages גם אם המייל הזה לא היה מגיע.</small>`;
}
