import { describe, expect, it } from "vitest";
import {
  formatPersonName,
  normalizePhilippineContactNumber,
  pastedPhilippineMobile,
  readPhilippineMobileInput,
  parsePersonName,
  validateEmail,
  validateMiddleInitial,
  validateName,
  validatePhilippineContactNumber,
} from "../../../../src/utils/form-validation";

describe("desktop form validation", () => {
  it("reads a mobile number the way people write it, keeping only the ten local digits (Postel)", () => {
    expect(readPhilippineMobileInput("0917-123-4567")).toBe("9171234567");
    expect(readPhilippineMobileInput("+63 (917) 123 4567")).toBe("9171234567");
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
  });

  it("round-trips the structured lead-admin name", () => {
    const formatted = formatPersonName({ firstName: "  María ", middleInitial: "l", lastName: " O'Neil-Santos " });
    expect(formatted).toBe("María L O'Neil-Santos");
    expect(parsePersonName(formatted)).toEqual({ firstName: "María", middleInitial: "L", lastName: "O'Neil-Santos" });
    expect(parsePersonName("Ma Regine Javier")).toEqual({ firstName: "Ma Regine", middleInitial: "", lastName: "Javier" });
  });

  it("enforces the name and middle-initial limits", () => {
    expect(validateName("Valid Name", "First name")).toBe("");
    expect(validateName("Name_1", "First name")).toBeTruthy();
    expect(validateName("N".repeat(51), "Last name")).toContain("50");
    expect(validateMiddleInitial("7")).toBe("Middle initial must be one letter.");
  });

  it("accepts valid email providers and restricts Philippine local-number prefixes", () => {
    expect(validateEmail("enterprise@gmail.com")).toBe("");
    expect(validateEmail("enterprise@outlook.com")).toBe("");
    expect(validateEmail("enterprise@company.ph")).toBe("");
    expect(validateEmail("enterprise@localhost")).toBe("Enter a valid email address.");
    expect(normalizePhilippineContactNumber("639181234567")).toBe("+639181234567");
    expect(validatePhilippineContactNumber("+638181234567", true)).toContain("starting with 9");
  });
});
