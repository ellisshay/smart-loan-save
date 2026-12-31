/**
 * The production build must not ship without the approved service disclosure.
 * Used by vite.config.ts. Development builds and the dev server are not affected.
 */
export const DISCLOSURE_MISSING_MESSAGE =
  "Production build stopped: the approved service disclosure is missing. " +
  "Paste the approved wording into src/data/serviceDisclosure.ts (SERVICE_DISCLOSURE). " +
  "בניית הפרודקשן נעצרה: חסר נוסח הגילוי המאושר ב-src/data/serviceDisclosure.ts.";

export function assertDisclosureReady(mode: string, text: string): void {
  if (mode === "production" && !String(text ?? "").trim()) throw new Error(DISCLOSURE_MISSING_MESSAGE);
}
