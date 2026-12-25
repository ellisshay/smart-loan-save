import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assertDisclosureReady } from "./serviceDisclosureGuard";

describe("production build needs the approved disclosure", () => {
  it("fails a production build while the text is empty or blank", () => {
    expect(() => assertDisclosureReady("production", "")).toThrow(/service disclosure is missing/);
    expect(() => assertDisclosureReady("production", "  \n ")).toThrow(/serviceDisclosure\.ts/);
  });

  it("passes once there is text, and never blocks development builds", () => {
    expect(() => assertDisclosureReady("production", "x")).not.toThrow();
    expect(() => assertDisclosureReady("development", "")).not.toThrow();
    expect(() => assertDisclosureReady("testenv", "")).not.toThrow();
  });

  it("vite.config.ts runs the check on build", () => {
    const config = readFileSync("vite.config.ts", "utf8");
    expect(config).toMatch(/assertDisclosureReady\(config\.mode, SERVICE_DISCLOSURE\)/);
    expect(config).toMatch(/plugins: \[requireServiceDisclosure\(\)/);
  });
});
