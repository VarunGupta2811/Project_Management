import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest, type ApiError } from "../api/client";
import type { Project } from "../types";

export default function ProjectsPage() {
  const { workspaceId } = useParams();
  const [projects, setProjects] = useState<Project[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  async function load() {
    try {
      const result = await apiRequest<{ data: Project[] }>(
        `/projects/workspaces/${workspaceId}/projects`,
      );
      setProjects(result.data);
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  useEffect(() => {
    if (workspaceId) void load();
  }, [workspaceId]);

  async function createProject(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await apiRequest<Project>(`/projects/workspaces/${workspaceId}/projects`, {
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
        <nav><Link to="/workspaces">Workspaces</Link></nav>
      </header>
      <section className="content-shell">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Workspace</span>
            <h1>Projects</h1>
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form className="inline-form" onSubmit={createProject}>
          <label htmlFor="project-name">New project</label>
          <input
            id="project-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Website redesign"
            required
          />
          <button type="submit" disabled={name.trim().length < 2}>Create project</button>
        </form>
        <div className="card-grid">
          {projects.map((project) => (
            <article className="resource-card" key={project.id}>
              <span className="resource-icon">P</span>
              <h2>{project.name}</h2>
              <p>{project.description ?? "No description"}</p>
              <Link to={`/projects/${project.id}/board`}>Open board</Link>
            </article>
          ))}
          {projects.length === 0 && <p className="empty-state">No projects yet.</p>}
        </div>
      </section>
    </main>
  );
}
