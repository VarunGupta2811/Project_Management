import bcrypt from "bcryptjs";
import { createHmac, randomInt } from "node:crypto";

export function hashOtp(otp: string) {
  const secret = process.env.OTP_HMAC_SECRET ?? process.env.SESSION_SECRET;
  if (!secret) throw new Error("OTP_HMAC_SECRET or SESSION_SECRET must be configured.");
  return createHmac("sha256", secret).update(otp).digest("hex");
}

export function generateOtp() {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}
