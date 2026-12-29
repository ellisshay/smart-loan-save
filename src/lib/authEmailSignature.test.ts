import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const templates = [
  "signup.tsx",
  "invite.tsx",
  "magic-link.tsx",
  "recovery.tsx",
  "email-change.tsx",
  "reauthentication.tsx",
];

describe("auth email signature", () => {
  it("uses Easy Morte as the auth sender name", () => {
    const hook = readFileSync("supabase/functions/auth-email-hook/index.ts", "utf8");
    expect(hook).toContain('from: `Easy Morte <info@${FROM_DOMAIN}>`');
    expect(hook).toContain('const SITE_NAME = "Easy Morte"');
  });

  it("adds the required signature to every auth template", () => {
    const signature = readFileSync("supabase/functions/_shared/email-templates/signature.tsx", "utf8");
    expect(signature).toContain("https://easymorte.co.il/email-logo.png");
    expect(signature).toContain("שירות לקוחות | Easy Morte");
    expect(signature).toContain("055-996-1997");
    expect(signature).toContain("tel:+972559961997");
    expect(signature).toContain("info@easymorte.co.il");
    for (const file of templates) {
      const source = readFileSync(`supabase/functions/_shared/email-templates/${file}`, "utf8");
      expect(source, file).toContain("<EmailSignature />");
    }
  });
});
