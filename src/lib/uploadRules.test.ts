import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  MAX_UPLOAD_BYTES, UPLOAD_ACCEPT, UPLOAD_EMPTY_ERROR, UPLOAD_SIZE_ERROR, UPLOAD_TYPE_ERROR,
  uploadContentType, uploadErrorMessage, uploadFileError,
} from "./uploadRules";

const f = (name: string, type: string, size = 1000) => ({ name, type, size });

describe("upload rules", () => {
  it("accepts PDF, JPG, PNG and WEBP up to 15MB", () => {
    for (const file of [f("a.pdf", "application/pdf"), f("b.JPG", "image/jpeg"), f("c.jpeg", "image/jpg"), f("d.png", "image/png"), f("e.webp", "image/webp"), f("x.pdf", "application/pdf", MAX_UPLOAD_BYTES)]) {
      expect(uploadFileError(file)).toBeNull();
    }
    expect(MAX_UPLOAD_BYTES).toBe(15 * 1024 * 1024);
  });

  it("rejects other types with a Hebrew message", () => {
    for (const file of [f("a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"), f("a.heic", "image/heic"), f("a.gif", "image/gif"), f("noext", ""), f("a.exe", "")]) {
      expect(uploadFileError(file)).toBe(UPLOAD_TYPE_ERROR);
    }
  });

  it("rejects a renamed file whose declared type does not match", () => {
    expect(uploadFileError(f("evil.pdf", "text/html"))).toBe(UPLOAD_TYPE_ERROR);
  });

  it("uses the extension when the browser gives no type", () => {
    expect(uploadContentType(f("scan.pdf", ""))).toBe("application/pdf");
  });

  it("rejects files over 15MB and empty files", () => {
    expect(uploadFileError(f("a.pdf", "application/pdf", MAX_UPLOAD_BYTES + 1))).toBe(UPLOAD_SIZE_ERROR);
    expect(uploadFileError(f("a.pdf", "application/pdf", 0))).toBe(UPLOAD_EMPTY_ERROR);
  });

  it("maps storage rejections to the same Hebrew wording", () => {
    expect(uploadErrorMessage({ message: "The object exceeded the maximum allowed size" })).toBe(UPLOAD_SIZE_ERROR);
    expect(uploadErrorMessage({ message: "mime type text/html is not supported" })).toBe(UPLOAD_TYPE_ERROR);
    expect(uploadErrorMessage({ message: "" })).toMatch(/נסו שוב/);
  });

  it("matches the bucket limits in the migration", () => {
    const sql = readFileSync("drizzle/migrations/0017_case_documents_upload_limits.sql", "utf8");
    expect(sql).toContain(`file_size_limit = ${MAX_UPLOAD_BYTES}`);
    for (const t of ["application/pdf", "image/jpeg", "image/png", "image/webp"]) expect(sql).toContain(`'${t}'`);
  });

  it("every case-documents upload goes through the rule", () => {
    for (const p of ["src/components/intake/StepDocuments.tsx", "src/pages/dashboard/DashboardDocuments.tsx", "src/components/tender/TenderSection.tsx"]) {
      const src = readFileSync(p, "utf8");
      const uploads = (src.match(/\.upload\(/g) || []).length;
      expect((src.match(/uploadFileError\(file\)/g) || []).length, p).toBe(uploads);
      expect(src, p).not.toMatch(/accept="[^"]*doc/);
      expect(src, p).toContain("UPLOAD_ACCEPT");
    }
    expect(UPLOAD_ACCEPT).not.toMatch(/doc/);
  });
});
