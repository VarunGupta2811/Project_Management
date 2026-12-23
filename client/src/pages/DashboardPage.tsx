import { useAuthStore } from "../store/auth";
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";
import { apiRequest, type ApiError } from "../api/client";
import Notifications from "../components/Notifications";
import type { Project, ProjectMetrics, Workspace } from "../types";

export default function DashboardPage() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const [projects, setProjects] = useState<Array<{ project: Project; metrics: ProjectMetrics }>>([]);
  const [error, setError] = useState("");
  const [totpQr, setTotpQr] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [jwtStatus, setJwtStatus] = useState("");
  const [disableTotpCode, setDisableTotpCode] = useState("");

  async function enableTotp() {
    setError("");
    try {
      const result = await apiRequest<{ secret: string; qrCode: string }>("/auth/2fa/enable", { method: "POST" });
      setTotpQr(result.qrCode);
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  async function verifyTotp() {
    setError("");
    try {
      await apiRequest("/auth/2fa/verify", {
        method: "POST",
        body: JSON.stringify({ code: totpCode }),
      });
      setTotpCode("");
      setError("");
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  async function disableTotp() {
    await apiRequest("/auth/2fa/disable", {
      method: "POST",
      body: JSON.stringify({ code: disableTotpCode }),
    }).catch((requestError) =>
      setError((requestError as ApiError).message),
    );
    setTotpQr("");
    setDisableTotpCode("");
  }

  async function issueJwt() {
    setJwtStatus("");
    try {
      await apiRequest<{ accessToken: string; expiresIn: number }>("/auth/token", { method: "POST" });
      setJwtStatus("JWT access token issued for 15 minutes.");
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  useEffect(() => {
    async function load() {
      try {
        const workspaces = await apiRequest<{ data: Workspace[] }>("/workspaces");
        const projectLists = await Promise.all(
          workspaces.data.map((workspace) =>
            apiRequest<{ data: Project[] }>(`/projects/workspaces/${workspace.id}/projects?limit=100`),
          ),
        );
        const allProjects = projectLists.flatMap((result) => result.data);
        const withMetrics = await Promise.all(
          allProjects.map(async (project) => ({
            project,
            metrics: await apiRequest<ProjectMetrics>(`/projects/${project.id}/metrics`),
          })),
        );
        setProjects(withMetrics);
      } catch (requestError) {
        setError((requestError as ApiError).message);
      }
    }
    void load();
  }, []);

  return (
    <main className="app-shell">
      <header className="topbar">
        <strong>TaskFlow</strong>
        <div className="topbar-actions">
          <Notifications />
          <button type="button" className="secondary-button" onClick={() => void logout()}>
            Sign out
          </button>
        </div>
      </header>
      <section className="dashboard">
        <span className="eyebrow">Dashboard</span>
        <h1>Welcome, {user?.name ?? "User"}</h1>
        {error && <p className="form-error" role="alert">{error}</p>}
        <section className="security-panel" aria-label="Advanced authentication">
          <div>
            <span className="eyebrow">Security</span>
            <h2>Advanced authentication</h2>
          </div>
          <div className="security-actions">
            <input
              aria-label="TOTP code to disable"
              inputMode="numeric"
              maxLength={6}
              value={disableTotpCode}
              onChange={(event) => setDisableTotpCode(event.target.value.replace(/\D/g, ""))}
              placeholder="TOTP code"
            />
            <button type="button" className="primary-button" onClick={() => void enableTotp()}>
              Set up TOTP
            </button>
            <button type="button" className="secondary-button" disabled={disableTotpCode.length !== 6} onClick={() => void disableTotp()}>
              Disable TOTP
            </button>
            <button type="button" className="secondary-button" onClick={() => void issueJwt()}>
              Issue JWT
            </button>
          </div>
          {totpQr && (
            <div className="totp-panel">
              <img src={totpQr} alt="TOTP QR enrollment code" />
              <label htmlFor="totp-code">Authenticator code</label>
              <input
                id="totp-code"
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, ""))}
              />
              <button type="button" className="primary-button" disabled={totpCode.length !== 6} onClick={() => void verifyTotp()}>
                Verify TOTP
              </button>
            </div>
          )}
          {jwtStatus && <p className="form-success" role="status">{jwtStatus}</p>}
        </section>
        {projects.length > 0 ? (
          <div className="dashboard-project-grid">
            {projects.map(({ project, metrics }) => (
              <article className="dashboard-project-card" key={project.id}>
                <div>
                  <span className="eyebrow">Project</span>
                  <h2>{project.name}</h2>
                </div>
                <div className="metrics-grid compact">
                  <article><span>Total</span><strong>{metrics.total}</strong></article>
                  <article><span>To do</span><strong>{metrics.todo}</strong></article>
                  <article><span>Active</span><strong>{metrics.inProgress + metrics.inReview}</strong></article>
                  <article><span>Done</span><strong>{metrics.done}</strong></article>
                  <article><span>Overdue</span><strong>{metrics.overdue}</strong></article>
                  <article><span>Complete</span><strong>{metrics.completionPercent}%</strong></article>
                </div>
                <Link className="primary-link" to={`/projects/${project.id}/board`}>Open board</Link>
              </article>
            ))}
          </div>
        ) : (
          <div>
            <p>No project metrics yet.</p>
            <Link className="primary-link" to="/workspaces">Open workspaces</Link>
          </div>
        )}
      </section>
    </main>
  );
}
