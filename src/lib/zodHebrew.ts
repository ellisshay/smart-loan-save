import { z } from "zod";

/** Hebrew fallbacks for Zod messages that would otherwise reach the screen in English. */
const hebrewErrorMap: z.ZodErrorMap = (issue, ctx) => {
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      if (issue.received === "nan" || issue.received === "undefined" || issue.received === "null") {
        return { message: issue.expected === "number" ? "נא להזין סכום" : "נא למלא את השדה" };
      }
      return { message: "הערך אינו תקין" };
    case z.ZodIssueCode.invalid_enum_value:
      return { message: "נא לבחור ערך מהרשימה" };
    case z.ZodIssueCode.invalid_literal:
      return { message: "יש לאשר את השדה" };
    case z.ZodIssueCode.invalid_string:
      if (issue.validation === "email") return { message: "נא להזין כתובת מייל תקינה" };
      return { message: "הערך אינו תקין" };
    case z.ZodIssueCode.too_small:
      if (issue.type === "string") return { message: "נא למלא את השדה" };
      if (issue.type === "number") return { message: "נא להזין סכום" };
      if (issue.type === "array") return { message: "נא לבחור לפחות אפשרות אחת" };
      return { message: "הערך קטן מדי" };
    case z.ZodIssueCode.too_big:
      return { message: issue.type === "string" ? "הערך ארוך מדי" : "הערך גדול מדי" };
    case z.ZodIssueCode.not_finite:
      return { message: "נא להזין סכום" };
    default:
      return { message: ctx.defaultError };
  }
};

z.setErrorMap(hebrewErrorMap);
