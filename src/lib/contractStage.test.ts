import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contractStageOf, requiredDocsFor, requiredDocTypesFor, REQUIRED_DOCS_NEW } from "@/types/intake";
import { completedIntakeSteps } from "@/lib/intakeCompletion";
import { chooseOpenCase, hasUploadableMissingDocs, requiredDocTypes } from "@/lib/intakeEntry";
import { documentRows } from "@/lib/mortgage/model";

const CORE = ["id_card", "payslips", "bank_statements"];

describe("contract stage decides whether the purchase contract is required", () => {
  it("existing cases without an answer keep requiring the contract", () => {
    expect(contractStageOf({})).toBeNull();
    expect(contractStageOf({ contract_stage: "maybe" })).toBeNull();
    expect(requiredDocTypesFor("new", {})).toEqual([...CORE, "purchase_contract"]);
    expect(requiredDocTypesFor("new", undefined)).toEqual([...CORE, "purchase_contract"]);
  });

  it("a signed contract is required; a pre-approval case does not need one", () => {
    expect(requiredDocTypesFor("new", { contract_stage: "signed" })).toEqual([...CORE, "purchase_contract"]);
    expect(requiredDocTypesFor("new", { contract_stage: "pre_approval" })).toEqual(CORE);
    // The contract is still offered as an optional upload.
    expect(requiredDocsFor("new", { contract_stage: "pre_approval" }).find((d) => d.type === "purchase_contract")).toMatchObject({ required: false });
  });

  it("refinance is unaffected", () => {
    expect(requiredDocTypesFor("refi", { contract_stage: "pre_approval" })).toEqual(["mortgage_report", ...CORE]);
  });

  it("never mutates the shared document list", () => {
    requiredDocsFor("new", { contract_stage: "pre_approval" });
    expect(REQUIRED_DOCS_NEW.find((d) => d.type === "purchase_contract")!.required).toBe(true);
  });
});

describe("every completeness check follows the answer", () => {
  it("intakeCompletion", () => {
    expect(completedIntakeSteps({}, "new", CORE)).not.toContain("documents");
    expect(completedIntakeSteps({ contract_stage: "pre_approval" }, "new", CORE)).toContain("documents");
    expect(completedIntakeSteps({ contract_stage: "signed" }, "new", CORE)).not.toContain("documents");
  });

  it("intakeEntry sends a paid pre-approval case with core documents to the dashboard, not back to documents", () => {
    const row = { id: "c1", case_type: "new", status: "InAnalysis", intake_complete: true, payment_succeeded: true, goal: null };
    expect(requiredDocTypes("new", { contract_stage: "pre_approval" })).toEqual(CORE);
    expect(hasUploadableMissingDocs({ ...row, intake_data: {} }, CORE)).toBe(true);
    expect(hasUploadableMissingDocs({ ...row, intake_data: { contract_stage: "pre_approval" } }, CORE)).toBe(false);
    expect(chooseOpenCase([{ ...row, intake_data: { contract_stage: "pre_approval" } }], { c1: CORE })).toEqual({ kind: "dashboard", caseId: "c1" });
  });

  it("dashboard model rows", () => {
    const docs = CORE.map((doc_type) => ({ doc_type, ai_extracted_data: { level: "green" } }));
    const missing = (intake: Record<string, unknown>) => documentRows("new", intake, docs).filter((r) => r.required && r.state === "missing").map((r) => r.type);
    expect(missing({})).toEqual(["purchase_contract"]);
    expect(missing({ contract_stage: "pre_approval" })).toEqual([]);
  });
});

describe("database parity", () => {
  it("the 72-hour readiness function lists the same documents as requiredDocTypesFor", () => {
    const sql = readFileSync(resolve(__dirname, "../../drizzle/migrations/0015_contract_stage_required_docs.sql"), "utf8");
    const arrays = [...sql.matchAll(/ARRAY\[([^\]]+)\]::text\[\]/g)].map((m) => m[1].split(",").map((s) => s.trim().replace(/'/g, "")));
    expect(arrays).toEqual([
      requiredDocTypesFor("refi", {}),
      requiredDocTypesFor("new", { contract_stage: "pre_approval" }),
      requiredDocTypesFor("new", {}),
    ]);
    expect(sql).toContain("_intake->>'contract_stage', '') = 'pre_approval'");
    expect(sql).toContain("required_mortgage_docs_ready(NEW.id, NEW.case_type, NEW.intake_data)");
  });
});
