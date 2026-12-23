/** Display name from the case's own answers (advisors have no access to customer profiles). */
export function borrowerName(intake: unknown): string {
  const b1 = (intake as { personal?: { borrower1?: { firstName?: string; lastName?: string } } } | null)?.personal?.borrower1;
  const name = [b1?.firstName, b1?.lastName].filter(Boolean).join(" ").trim();
  return name || "ללא שם";
}

import type { CaseType } from "@/types/intake";

/** The case fields an advisor screen works with. */
export interface TeamCase {
  id: string;
  case_number: string;
  case_type: CaseType;
  status: string;
  goal: string | null;
  created_at: string;
  updated_at: string;
  current_step: number;
  intake_complete: boolean;
  intake_data: Record<string, unknown> | null;
  assigned_advisor_id: string | null;
}

/** Columns an advisor screen loads. Deliberately no payment, consent or email-tracking fields. */
export const TEAM_CASE_COLUMNS = "id, case_number, case_type, status, goal, created_at, updated_at, current_step, intake_complete, intake_data, assigned_advisor_id";
