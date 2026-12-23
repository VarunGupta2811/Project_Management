import nodemailer from "nodemailer";

const smtpHost = process.env.SMTP_HOST;
const smtpUser = process.env.SMTP_USER;
const smtpPassword = process.env.SMTP_PASS;
const configuredForSmtp = Boolean(smtpHost && smtpUser && smtpPassword);

const transporter = nodemailer.createTransport(
  configuredForSmtp
    ? {
        host: smtpHost,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: process.env.SMTP_SECURE === "true",
        auth: {
          user: smtpUser,
          pass: smtpPassword,
        },
      }
    : {
        host: "localhost",
        port: Number(process.env.SMTP_PORT ?? 1025),
        secure: false,
      },
);

export async function sendOtpEmail(email: string, otp: string, purpose: "registration" | "password reset") {
  await transporter.sendMail({
    from: process.env.EMAIL_FROM ?? "TaskFlow <no-reply@taskflow.local>",
    to: email,
    subject: `Your TaskFlow ${purpose} code`,
    text: `Your verification code is ${otp}. It expires in 10 minutes.`,
  });
}
