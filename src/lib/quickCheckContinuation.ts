import { supabase } from "@/integrations/supabase/client";

const STORE = "easymort_quick_check";

export function quickCheckCasePath(token: string) {
  return `/intake?quickCheck=${encodeURIComponent(token)}`;
}

/** Load a consented inquiry owned by the signed-in user before the intake form mounts. */
export async function restoreQuickCheckForCase(token: string) {
  const { data, error } = await supabase.functions.invoke("quick-check-continue", { body: { token } });
  const answers = data?.answers;
  if (error || !answers || typeof answers !== "object" || Array.isArray(answers)) {
    throw new Error("quick_check_restore_failed");
  }
  if (!["first", "upgrade", "refi"].includes(String(answers.goal))) {
    throw new Error("quick_check_restore_invalid");
  }

  let previous: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE) || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) previous = parsed;
  } catch { /* A damaged local draft must not block the server-owned copy. */ }

  const sameInquiry = previous.token === token;
  const previousAnswers = sameInquiry && previous.answers && typeof previous.answers === "object" && !Array.isArray(previous.answers)
    ? previous.answers as Record<string, unknown>
    : {};
  const restored = {
    ...(sameInquiry ? previous : {}),
    token,
    answers: { ...previousAnswers, ...answers },
  };
  localStorage.setItem(STORE, JSON.stringify(restored));
  return restored;
}
