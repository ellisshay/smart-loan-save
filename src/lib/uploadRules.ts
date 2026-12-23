/**
 * Case document upload rules. The same limits are set on the storage bucket
 * (drizzle/migrations/0017_case_documents_upload_limits.sql); keep the two in step.
 */
export const MAX_UPLOAD_MB = 15;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const TYPES_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export const ALLOWED_UPLOAD_MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;

/** Value for <input type="file" accept>. */
export const UPLOAD_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";

export const UPLOAD_TYPE_ERROR = "אפשר להעלות רק קובצי PDF, JPG, PNG או WEBP.";
export const UPLOAD_SIZE_ERROR = `הקובץ גדול מ-${MAX_UPLOAD_MB}MB. אפשר לצלם שוב באיכות נמוכה יותר או לשמור את ה-PDF בגודל קטן יותר.`;
export const UPLOAD_EMPTY_ERROR = "הקובץ ריק. בחרו את הקובץ שוב.";

const extensionOf = (name: string) => (name.includes(".") ? name.split(".").pop()!.toLowerCase() : "");

/** The content type to store, or null when the file is not an allowed type. */
export function uploadContentType(file: Pick<File, "name" | "type">): string | null {
  const byExtension = TYPES_BY_EXTENSION[extensionOf(file.name)];
  if (!byExtension) return null;
  const declared = (file.type || "").toLowerCase();
  if (declared && declared !== byExtension && !(declared === "image/jpg" && byExtension === "image/jpeg")) return null;
  return byExtension;
}

/** A Hebrew message explaining why the file cannot be uploaded, or null when it is fine. */
export function uploadFileError(file: Pick<File, "name" | "type" | "size">): string | null {
  if (!uploadContentType(file)) return UPLOAD_TYPE_ERROR;
  if (file.size === 0) return UPLOAD_EMPTY_ERROR;
  if (file.size > MAX_UPLOAD_BYTES) return UPLOAD_SIZE_ERROR;
  return null;
}

/** Turns a storage rejection into the same Hebrew wording as the browser check. */
export function uploadErrorMessage(error: { message?: string; statusCode?: string | number } | null | undefined): string {
  const message = String(error?.message || "");
  if (/maximum allowed size|payload too large|too large/i.test(message) || String(error?.statusCode) === "413") return UPLOAD_SIZE_ERROR;
  if (/mime type|not supported|invalid_mime_type/i.test(message) || String(error?.statusCode) === "415") return UPLOAD_TYPE_ERROR;
  return message || "ההעלאה נכשלה. נסו שוב.";
}
