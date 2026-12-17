import { z } from "zod";

export const ISRAELI_MOBILE = /^(05\d{8}|\+9725\d{8})$/;

export function normalizeIsraeliMobile(value: string) {
  return value.replace(/[\s()-]/g, "");
}

/** 05XXXXXXXX, whether the visitor typed spaces, dashes, or a +972 prefix. */
export function toLocalIsraeliMobile(value: string): string | null {
  const compact = normalizeIsraeliMobile(value);
  const local = compact.startsWith("+972") ? `0${compact.slice(4)}` : compact.startsWith("972") ? `0${compact.slice(3)}` : compact;
  return /^05\d{8}$/.test(local) ? local : null;
}

/** Same rule as the quick check. Empty and letters fail. */
export function israeliMobileError(value: string): string | null {
  return ISRAELI_MOBILE.test(normalizeIsraeliMobile(value)) ? null : "נא להזין מספר טלפון תקין";
}

export const quickCheckContactSchema = z.object({
  firstName: z.string().trim().min(2, "יש להזין שם (לפחות שני תווים)").max(40).regex(/^[^<>\p{Cc}]+$/u, "שם לא תקין"),
  phone: z.string().max(30).transform(normalizeIsraeliMobile).pipe(z.string().regex(ISRAELI_MOBILE, "יש להזין מספר נייד ישראלי תקין")),
});

export const formatAmount = (value: number) => Number.isFinite(value) ? value.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "";
export const parseAmount = (value: string) => /^\d[\d,]*$/.test(value) ? Number(value.replace(/,/g, "")) : value === "" ? 0 : null;