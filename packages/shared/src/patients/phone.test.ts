import { describe, expect, it } from "vitest";
import { formatPhone } from "./phone";

describe("formatPhone", () => {
  it("writes a ten-digit number with dashes, however it was typed", () => {
    expect(formatPhone("6045550100")).toBe("604-555-0100");
    expect(formatPhone("(604) 555 0100")).toBe("604-555-0100");
    expect(formatPhone("+1 604.555.0100")).toBe("604-555-0100");
    expect(formatPhone("604-555-0100")).toBe("604-555-0100");
  });

  it("leaves anything else as typed", () => {
    expect(formatPhone(" 555 0100 ")).toBe("555 0100");
    expect(formatPhone("604-555-0100 ext 12")).toBe("604-555-0100 ext 12");
    expect(formatPhone("+44 20 7946 0958")).toBe("+44 20 7946 0958");
  });
});
