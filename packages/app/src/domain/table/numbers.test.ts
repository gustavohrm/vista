import { describe, expect, it } from "vitest";

import { decimalPlacesOf, parseTableNumber, readsDecimalComma } from "./numbers";

const POINT = { decimalComma: false };
const COMMA = { decimalComma: true };

describe("the number rule", () => {
  it("reads digits, a minus, and a decimal part after a point, trimming spaces", () => {
    expect(parseTableNumber(" -12.5 ", POINT)).toBe(-12.5);
    expect(parseTableNumber("7", POINT)).toBe(7);
  });

  it("reads a decimal comma only in a file whose separator isn't a comma", () => {
    expect(parseTableNumber("1,5", POINT)).toBeNull();
    expect(parseTableNumber("1,5", COMMA)).toBe(1.5);
    expect(readsDecimalComma(",")).toBe(false);
    expect(readsDecimalComma(";")).toBe(true);
  });

  it("does not read grouped digits, currency, percents, or partial numbers", () => {
    for (const value of ["1,000", "1,000.5", "$5", "5%", "1e3", ".5", "5.", "", "-", "+3", "1 000"]) {
      expect(parseTableNumber(value, POINT)).toBeNull();
    }
    expect(parseTableNumber("1.000,5", COMMA)).toBeNull();
  });

  it("counts a number's decimal places", () => {
    expect(decimalPlacesOf("1.25")).toBe(2);
    expect(decimalPlacesOf("3")).toBe(0);
  });
});
