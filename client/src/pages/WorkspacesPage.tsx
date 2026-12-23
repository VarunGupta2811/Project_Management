import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest, type ApiError } from "../api/client";
import type { Workspace } from "../types";

export default function WorkspacesPage() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const result = await apiRequest<{ data: Workspace[] }>("/workspaces");
      setWorkspaces(result.data);
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function createWorkspace(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await apiRequest<Workspace>("/workspaces", {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setName("");
      await load();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <strong>TaskFlow</strong>
        <nav><Link to="/dashboard">Dashboard</Link></nav>
      </header>
      <section className="content-shell">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Organization</span>
            <h1>Workspaces</h1>
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form className="inline-form" onSubmit={createWorkspace}>
          <label htmlFor="workspace-name">New workspace</label>
          <input
            id="workspace-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Engineering"
            required
          />
          <button type="submit" disabled={name.trim().length < 2}>Create workspace</button>
        </form>
        <div className="card-grid">
          {workspaces.map((workspace) => (
            <article className="resource-card" key={workspace.id}>
              <span className="resource-icon">W</span>
              <h2>{workspace.name}</h2>
              <Link to={`/workspaces/${workspace.id}/projects`}>View projects</Link>
            </article>
          ))}
          {workspaces.length === 0 && <p className="empty-state">No workspaces yet.</p>}
        </div>
      </section>
    </main>
  );
}
