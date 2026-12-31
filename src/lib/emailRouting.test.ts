import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync("supabase/functions/_shared/gmail.ts", "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

type Mailer = {
  ADMIN_EMAIL?: string;
  CONTACT_EMAIL?: string;
  SENDER_NAME?: string;
  sendEmail?: (to: string, subject: string, html: string) => Promise<unknown>;
  wrap?: (title: string, body: string) => string;
  wrapClient?: (title: string, body: string) => string;
  confirmationEmail?: () => { subject: string; html: string };
  emailSignatureHtml?: () => string;
};

const decodeB64 = (value: string) => {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
};

const decodeRaw = (raw: string) => decodeB64(raw);

const decodeHtml = (message: string) => {
  const parts = message.split("\r\n\r\n");
  return decodeB64((parts[1] ?? "").replace(/\s+/g, ""));
};

const loadMailer = (fetchMock = vi.fn(), mailbox = "info@easymorte.co.il") => {
  const exports: Mailer = {};
  const wrappedFetch = vi.fn(async (url: string, init?: RequestInit) => {
    if (String(url).includes("/users/me/profile")) {
      return { ok: true, status: 200, json: async () => ({ emailAddress: mailbox }) };
    }
    return fetchMock(url, init);
  });
  runInNewContext(compiled, {
    exports, btoa, TextEncoder, fetch: wrappedFetch,
    Deno: { env: { get: () => "test-only" } },
  });
  return { mailer: exports, fetchMock: wrappedFetch };
};

afterEach(() => vi.unstubAllGlobals());

describe("official email routing", () => {
  it("routes internal notifications to info@easymorte.co.il", () => {
    const { mailer } = loadMailer();
    expect(mailer.ADMIN_EMAIL).toBe("info@easymorte.co.il");
    expect(mailer.CONTACT_EMAIL).toBe("info@easymorte.co.il");
    expect(mailer.SENDER_NAME).toBe("Easy Morte");
  });

  it("sends as Easy Morte and routes customer replies to info@easymorte.co.il", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    const { mailer, fetchMock: wrapped } = loadMailer(fetchMock);
    if (!mailer.sendEmail) throw new Error("Mailer missing");
    await mailer.sendEmail("client@example.test", "Test", "<p>Test</p>");
    const sendCall = wrapped.mock.calls.find((call) => String(call[0]).includes("/messages/send"));
    const request = sendCall?.[1] as { body: string };
    const { raw } = JSON.parse(request.body);
    const message = decodeRaw(raw);
    expect(message.split("\r\n")).toContain("From: Easy Morte <info@easymorte.co.il>");
    expect(message.split("\r\n")).toContain("Reply-To: info@easymorte.co.il");
    expect(decodeHtml(message)).toContain("שירות לקוחות | Easy Morte");
    expect(decodeHtml(message)).toContain("https://easymorte.co.il/email-logo.png");
    expect(decodeHtml(message)).toContain("055-996-1997");
  });

  it("fails closed when the connected Gmail mailbox is not allowed", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    const { mailer } = loadMailer(fetchMock, "other@example.test");
    if (!mailer.sendEmail) throw new Error("Mailer missing");
    await expect(mailer.sendEmail("client@example.test", "Test", "<p>Test</p>")).rejects.toThrow("gmail_mailbox_mismatch");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("puts the required signature on wrap, wrapClient and the confirmation email", () => {
    const { mailer } = loadMailer();
    const signatureBits = [
      "https://easymorte.co.il/email-logo.png",
      "שירות לקוחות | Easy Morte",
      "055-996-1997",
      "tel:+972559961997",
      "info@easymorte.co.il",
      "easymorte.co.il",
    ];
    for (const html of [mailer.wrap?.("כותרת", "<p>גוף</p>"), mailer.wrapClient?.("כותרת", "<p>גוף</p>"), mailer.confirmationEmail?.().html]) {
      expect(html).toBeTruthy();
      for (const bit of signatureBits) expect(html).toContain(bit);
    }
    const confirmation = mailer.confirmationEmail?.();
    expect(confirmation?.subject).toBe("הבקשה התקבלה ב-Easy Morte");
    expect(confirmation?.html).toContain("קיבלנו את הפנייה שלך באתר Easy Morte");
    expect(confirmation?.html).toContain("הצוות יחזור אלייך בהקדם האפשרי");
    expect(confirmation?.html).not.toMatch(/שעות|מחיר|₪/);
  });
});
