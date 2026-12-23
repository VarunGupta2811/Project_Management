import { describe, expect, it } from "vitest";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyRegisterSchema,
} from "./auth.schemas.js";
import { generateOtp, hashOtp, hashPassword, verifyPassword } from "./auth.utils.js";

process.env.SESSION_SECRET ??= "test-session-secret";

describe("authentication schemas", () => {
  it("accepts valid registration input", () => {
    expect(
      registerSchema.parse({
        name: "Ada Lovelace",
        email: "ADA@example.com",
        password: "A-secure-password",
      }),
    ).toMatchObject({ email: "ada@example.com" });
  });

  it("rejects weak registration passwords", () => {
    expect(() =>
      registerSchema.parse({
        name: "Ada Lovelace",
        email: "ada@example.com",
        password: "short",
      }),
    ).toThrow();
  });

  it("requires a six-digit OTP", () => {
    expect(() =>
      verifyRegisterSchema.parse({
        email: "ada@example.com",
        otp: "123",
      }),
    ).toThrow();
  });

  it("validates login and password-reset payloads", () => {
    expect(loginSchema.parse({ email: "ada@example.com", password: "password" })).toBeTruthy();
    expect(forgotPasswordSchema.parse({ email: "ada@example.com" })).toBeTruthy();
    expect(
      resetPasswordSchema.parse({
        email: "ada@example.com",
        otp: "123456",
        password: "A-new-password",
      }),
    ).toBeTruthy();
  });
});

describe("authentication utilities", () => {
  it("generates OTP hashes and six-digit codes", () => {
    const otp = generateOtp();
    expect(otp).toMatch(/^\d{6}$/);
    expect(hashOtp(otp)).toMatch(/^[a-f0-f]{64}$/);
  });

  it("hashes and verifies passwords", async () => {
    const hash = await hashPassword("A-secure-password");
    expect(hash).not.toBe("A-secure-password");
    await expect(verifyPassword("A-secure-password", hash)).resolves.toBe(true);
    await expect(verifyPassword("wrong-password", hash)).resolves.toBe(false);
  });
});
