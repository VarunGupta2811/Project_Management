import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "react-router-dom";
import { useAuthStore } from "../store/auth";
import { apiRequest, setCsrfToken, type ApiError } from "../api/client";
import { useState } from "react";

const schema = z.object({
  email: z.email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

type FormValues = z.infer<typeof schema>;

export default function LoginPage() {
  const login = useAuthStore((state) => state.login);
  const navigate = useNavigate();
  const [serverError, setServerError] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });

  async function onSubmit(values: FormValues) {
    setServerError("");
    try {
      await login(values.email, values.password);
      navigate("/dashboard");
    } catch (error) {
      const apiError = error as ApiError & { code?: string };
      if (apiError.code === "MFA_REQUIRED") {
        if (apiError.csrfToken) setCsrfToken(apiError.csrfToken);
        setMfaRequired(true);
        setServerError("");
      } else {
        setServerError(apiError.message);
      }
    }
  }

  async function verifyMfa() {
    setServerError("");
    try {
      const result = await apiRequest<{ verified: true; csrfToken: string }>("/auth/2fa/login/verify", {
        method: "POST",
        body: JSON.stringify({ code: mfaCode }),
      });
      setCsrfToken(result.csrfToken);
      await useAuthStore.getState().loadSession();
      navigate("/dashboard");
    } catch (error) {
      setServerError((error as ApiError).message);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div>
          <span className="eyebrow">Welcome back</span>
          <h1>Sign in to TaskFlow</h1>
        </div>
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <label htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" {...register("email")} />
          {errors.email && <p className="field-error">{errors.email.message}</p>}

          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="current-password" {...register("password")} />
          {errors.password && <p className="field-error">{errors.password.message}</p>}

          {serverError && <p className="form-error" role="alert">{serverError}</p>}
          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Signing in..." : "Sign in"}
          </button>
        </form>
        {mfaRequired && (
          <div className="otp-panel">
            <label htmlFor="mfa-code">Authenticator code</label>
            <input
              id="mfa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={mfaCode}
              onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, ""))}
            />
            <button type="button" disabled={mfaCode.length !== 6} onClick={() => void verifyMfa()}>
              Verify authenticator
            </button>
          </div>
        )}
        <p className="auth-link">
          New to TaskFlow? <Link to="/register">Create an account</Link>
        </p>
      </section>
    </main>
  );
}
