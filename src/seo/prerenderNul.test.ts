import { describe, expect, it } from "vitest";
import { stripNul } from "@/entry-server";

describe("prerendered HTML has no NUL characters", () => {
  it("removes the zero byte React 18 leaves between Hebrew letters", () => {
    expect(stripNul("ה\u0000כוללת")).toBe("הכוללת");
    expect(stripNul("ללא שינוי")).toBe("ללא שינוי");
  });
});
