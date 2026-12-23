import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link } from "react-router-dom";
import { apiRequest } from "../api/client";
import type { ApiError } from "../api/client";
import { useState } from "react";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must have at least 2 characters").max(100),
  email: z.email("Enter a valid email"),
  password: z.string().min(8, "Password must have at least 8 characters").max(128),
});

type FormValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [otpEmail, setOtpEmail] = useState("");
  const [otp, setOtp] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(registerSchema),
  });

  async function onSubmit(values: FormValues) {
    setError("");
    setMessage("");
    try {
      await apiRequest("/auth/register", {
        method: "POST",
        body: JSON.stringify(values),
      });
      setOtpEmail(values.email);
      setMessage("Registration started. Enter the code sent to your email.");
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  async function verifyOtp() {
    setError("");
    try {
      await apiRequest("/auth/register/verify", {
        method: "POST",
        body: JSON.stringify({ email: otpEmail, otp }),
      });
      setMessage("Email verified. You can now sign in.");
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div>
          <span className="eyebrow">Get started</span>
          <h1>Create your account</h1>
        </div>
        {!otpEmail ? (
          <form onSubmit={handleSubmit(onSubmit)} noValidate>
            <label htmlFor="name">Name</label>
            <input id="name" autoComplete="name" {...register("name")} />
            {errors.name && <p className="field-error">{errors.name.message}</p>}

            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" {...register("email")} />
            {errors.email && <p className="field-error">{errors.email.message}</p>}

            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="new-password" {...register("password")} />
            {errors.password && <p className="field-error">{errors.password.message}</p>}

            {error && <p className="form-error" role="alert">{error}</p>}
            <button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Sending code..." : "Send verification code"}
            </button>
          </form>
        ) : (
          <div className="otp-panel">
            <label htmlFor="otp">Verification code</label>
            <input
              id="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={otp}
              onChange={(event) => setOtp(event.target.value.replace(/\D/g, ""))}
            />
            {error && <p className="form-error" role="alert">{error}</p>}
            {message && <p className="form-success" role="status">{message}</p>}
            <button type="button" onClick={verifyOtp} disabled={otp.length !== 6}>Verify account</button>
          </div>
        )}
        <p className="auth-link">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </section>
    </main>
  );
}
