#!/usr/bin/env node
// Fake data for the TEST Supabase project: 1 admin, 2 advisors, 4 clients with cases.
// Reads TEST_SUPABASE_URL and TEST_SUPABASE_SERVICE_ROLE_KEY from the environment only.
// Refuses to run against the live project, or against a project that has real users.
// Passwords are generated here and written to test-env-credentials.local (ignored by git).
//
//   $env:TEST_SUPABASE_URL="https://<test-ref>.supabase.co"
//   $env:TEST_SUPABASE_SERVICE_ROLE_KEY="<service role key of the TEST project>"
//   node scripts/test-env/seed.mjs
import { createClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";

const LIVE_MARKERS = ["galdnzngimxthzzjqkjc", "4b849b81-37df-4d9a-a81a-3227ac0be891"];
const DOMAIN = "example.test"; // reserved domain: mail to it can never be delivered
const OUT = "test-env-credentials.local";

export function refuseReason(url, key) {
  if (!url || !key) return "TEST_SUPABASE_URL and TEST_SUPABASE_SERVICE_ROLE_KEY must be set";
  if (LIVE_MARKERS.some((m) => url.toLowerCase().includes(m))) return "this is the LIVE project";
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url)) return "TEST_SUPABASE_URL must look like https://<ref>.supabase.co";
  return null;
}

export const PEOPLE = [
  { key: "admin", email: `admin@${DOMAIN}`, first: "מנהל", last: "בדיקה", roles: ["admin"] },
  { key: "advisor1", email: `advisor1@${DOMAIN}`, first: "יועצת", last: "בדיקה א", roles: ["mortgage_advisor"] },
  { key: "advisor2", email: `advisor2@${DOMAIN}`, first: "יועץ", last: "בדיקה ב", roles: ["mortgage_advisor"] },
  { key: "client_contract", email: `client-contract@${DOMAIN}`, first: "לקוח", last: "עם חוזה", roles: [] },
  { key: "client_nocontract", email: `client-nocontract@${DOMAIN}`, first: "לקוחה", last: "בלי חוזה", roles: [] },
  { key: "client_refi", email: `client-refi@${DOMAIN}`, first: "לקוח", last: "מחזור", roles: [] },
  { key: "client_unassigned", email: `client-unassigned@${DOMAIN}`, first: "לקוחה", last: "לא משויכת", roles: [] },
];

// One case per client. Draft cases are filled through the site in the end-to-end test.
export const CASES = [
  { owner: "client_contract", case_type: "new", advisor: "advisor1", intake: { contract_stage: "signed" } },
  { owner: "client_nocontract", case_type: "new", advisor: "advisor1", intake: { contract_stage: "pre_approval" } },
  { owner: "client_refi", case_type: "refi", advisor: "advisor2", intake: {} },
  // Paid and complete, assigned to nobody: no advisor may see it.
  { owner: "client_unassigned", case_type: "new", advisor: null, intake: { contract_stage: "signed" }, paid: true },
];

const password = () => `Tst-${randomBytes(12).toString("base64url")}!9`;
// Fake Israeli-format mobile numbers in a block that is not assigned to subscribers.
const phoneFor = (i) => `05000000${String(10 + i)}`;

async function main() {
  const url = process.env.TEST_SUPABASE_URL;
  const key = process.env.TEST_SUPABASE_SERVICE_ROLE_KEY;
  const reason = refuseReason(url, key);
  if (reason) { console.error(`Refusing to seed: ${reason}.`); process.exit(2); }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // A project with real users is not a test project.
  const { data: list, error: listErr } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listErr) throw listErr;
  const foreign = list.users.filter((u) => !String(u.email || "").endsWith(`@${DOMAIN}`));
  if (foreign.length) { console.error(`Refusing to seed: the project has ${foreign.length} user(s) outside @${DOMAIN}.`); process.exit(3); }

  const ids = {}; const creds = {};
  for (const [i, p] of PEOPLE.entries()) {
    const pw = password();
    const existing = list.users.find((u) => u.email === p.email);
    const meta = { first_name: p.first, last_name: p.last, phone: phoneFor(i) };
    const res = existing
      ? await db.auth.admin.updateUserById(existing.id, { password: pw, user_metadata: meta, email_confirm: true })
      : await db.auth.admin.createUser({ email: p.email, password: pw, email_confirm: true, user_metadata: meta });
    if (res.error) throw res.error;
    ids[p.key] = res.data.user.id; creds[p.key] = { email: p.email, password: pw, roles: p.roles.length ? p.roles : ["user"] };
    for (const role of p.roles) {
      const { error } = await db.from("user_roles").upsert({ user_id: ids[p.key], role }, { onConflict: "user_id,role", ignoreDuplicates: true });
      if (error) throw error;
    }
  }

  const caseIds = {};
  for (const c of CASES) {
    const owner = ids[c.owner];
    const { data: found } = await db.from("cases").select("id").eq("user_id", owner).limit(1);
    const row = {
      user_id: owner, case_type: c.case_type, assigned_advisor_id: c.advisor ? ids[c.advisor] : null,
      intake_data: c.intake, status: c.paid ? "WaitingForDocs" : "Draft",
      payment_succeeded: !!c.paid, intake_complete: !!c.paid,
    };
    const res = found?.length
      ? await db.from("cases").update(row).eq("id", found[0].id).select("id, case_number").single()
      : await db.from("cases").insert(row).select("id, case_number").single();
    if (res.error) throw res.error;
    caseIds[c.owner] = res.data;
  }

  writeFileSync(OUT, JSON.stringify({ project: url, created: new Date().toISOString(), users: creds, cases: caseIds }, null, 2));
  console.log(`Seeded ${PEOPLE.length} users and ${CASES.length} cases. Credentials: ${OUT} (not in git).`);
  console.log("Staff must enrol TOTP on first sign-in (/admin or /team).");
}

if (process.argv[1]?.endsWith("seed.mjs")) {
  main().catch((e) => { console.error(e?.message || e); process.exit(1); });
}
