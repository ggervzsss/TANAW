import { describe, expect, it } from "vitest";
import {
  composeApiPersonName,
  formatPersonName,
  normalizePhilippineContactNumber,
  pastedPhilippineMobile,
  readPhilippineMobileInput,
  parsePersonName,
  validateEmail,
  validateMiddleInitial,
  validatePersonName,
  validatePhilippineContactNumber,
} from "../../../../src/shared/utils/accountValidation";

describe("account validation", () => {
  it("normalizes structured names while preserving the API contract", () => {
    const parts = { firstName: "  Ana  Maria ", middleInitial: "q", lastName: " de la Cruz " };
    expect(formatPersonName(parts)).toBe("Ana Maria Q de la Cruz");
    expect(composeApiPersonName(parts)).toEqual({ firstName: "Ana Maria", lastName: "Q de la Cruz" });
    expect(parsePersonName("Ana Q de la Cruz")).toEqual({ firstName: "Ana", middleInitial: "Q", lastName: "de la Cruz" });
    expect(parsePersonName("Ma Regine Javier")).toEqual({ firstName: "Ma Regine", middleInitial: "", lastName: "Javier" });
    expect(parsePersonName("Ana de la Cruz")).toEqual({ firstName: "Ana", middleInitial: "", lastName: "de la Cruz" });
  });

  it("rejects invalid or oversized name values", () => {
    expect(validatePersonName("123", "First name")).toBeTruthy();
    expect(validatePersonName("A", "First name")).toBeTruthy();
    expect(validatePersonName("A".repeat(51), "First name")).toContain("50");
    expect(validateMiddleInitial("AB")).toBe("Middle initial must be one letter.");
    expect(validateMiddleInitial("ñ")).toBe("");
  });

  it("accepts valid email addresses from any provider", () => {
    expect(validateEmail("USER@GMAIL.COM")).toBe("");
    expect(validateEmail("user@outlook.com")).toBe("");
    expect(validateEmail("tourism.officer@municipality.gov.ph")).toBe("");
    expect(validateEmail("invalid-address")).toBe("Enter a valid email address.");
    expect(validateEmail("user@localhost")).toBe("Enter a valid email address.");
  });

  it("normalizes valid Philippine mobile formats and rejects non-9 local numbers", () => {
    expect(normalizePhilippineContactNumber("0917 123 4567")).toBe("+639171234567");
    expect(normalizePhilippineContactNumber("+63 (917) 123-4567")).toBe("+639171234567");
    expect(validatePhilippineContactNumber("+633331234567", true)).toContain("starting with 9");
    expect(validatePhilippineContactNumber("+63917123456", true)).toContain("10 digits");
  });

  it("reads a mobile number the way people write it, keeping only the ten local digits (Postel)", () => {
    expect(readPhilippineMobileInput("0917-123-4567")).toBe("9171234567");
    expect(readPhilippineMobileInput("+63 (917) 123 4567")).toBe("9171234567");
    expect(readPhilippineMobileInput("917.123.4567")).toBe("9171234567");
    expect(readPhilippineMobileInput("917 ")).toBe("917");
    expect(readPhilippineMobileInput("")).toBe("");
    expect(readPhilippineMobileInput("call 0917")).toBeNull();
    expect(readPhilippineMobileInput("0817 123 4567")).toBeNull();
  });

  it("replaces the field with a whole pasted number and inserts anything shorter at the caret", () => {
    expect(pastedPhilippineMobile("91", "+63 917 123 4567", 2, 2)).toBe("+63 917 123 4567");
    expect(pastedPhilippineMobile("9171", "23", 4, 4)).toBe("917123");
    expect(pastedPhilippineMobile("917", "0918.765.4321", 3, 3)).toBe("0918.765.4321");
    expect(pastedPhilippineMobile("9171234567", "+63.918.765.4321", 10, 10)).toBe("+63.918.765.4321");
    expect(readPhilippineMobileInput(pastedPhilippineMobile("917", "0918.765.4321", 3, 3))).toBe("9187654321");
    expect(pastedPhilippineMobile("9179994567", "123", 3, 6)).toBe("9171234567");
  });

  it("accepts a blank optional contact number without manufacturing a +63 value", () => {
    expect(normalizePhilippineContactNumber("")).toBe("");
    expect(validatePhilippineContactNumber("", false)).toBe("");
    expect(validatePhilippineContactNumber("", true)).toBeTruthy();
  });
});
