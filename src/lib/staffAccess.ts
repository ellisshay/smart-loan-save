import { supabase } from "@/integrations/supabase/client";

/** The staff area a signed-in user may enter. Advisors never get admin rights here. */
export type StaffArea = "admin" | "advisor";

/**
 * True when the signed-in user holds the role. Reads the user's own role rows, which stay
 * readable before two-step verification, so the gate can send staff to enrollment.
 * Only decides which screen opens; staff data itself needs the database rules.
 */
export async function hasOwnRole(role: "admin" | "mortgage_advisor"): Promise<boolean> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", role);
  return !error && (data?.length ?? 0) > 0;
}
