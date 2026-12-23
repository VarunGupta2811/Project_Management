import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest, type ApiError } from "../api/client";
import Notifications from "../components/Notifications";
import type { Task } from "../types";

export default function CalendarPage() {
  const { projectId } = useParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [month, setMonth] = useState(() => new Date());
  const [error, setError] = useState("");

  useEffect(() => {
    if (!projectId) return;
    void apiRequest<{ data: Task[] }>(`/projects/${projectId}/tasks?limit=100`)
      .then((result) => setTasks(result.data.filter((task) => task.dueDate)))
      .catch((requestError) => setError((requestError as ApiError).message));
  }, [projectId]);

  const days = useMemo(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const first = new Date(year, monthIndex, 1);
    const startOffset = first.getDay();
    const count = new Date(year, monthIndex + 1, 0).getDate();
    return Array.from({ length: 42 }, (_, index) => {
      const dayNumber = index - startOffset + 1;
      return dayNumber >= 1 && dayNumber <= count
        ? new Date(year, monthIndex, dayNumber)
        : null;
    });
  }, [month]);

  function moveMonth(delta: number) {
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  }

  return (
    <main className="app-shell calendar-shell">
      <header className="topbar">
        <strong>TaskFlow</strong>
        <div className="topbar-actions">
          <nav><Link to={`/projects/${projectId}/board`}>Board</Link></nav>
          <Notifications />
        </div>
      </header>
      <section className="calendar-page">
        <div className="calendar-heading">
          <div>
            <span className="eyebrow">Due dates</span>
            <h1>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h1>
          </div>
          <div className="calendar-controls">
            <button type="button" onClick={() => moveMonth(-1)}>Previous</button>
            <button type="button" onClick={() => setMonth(new Date())}>Today</button>
            <button type="button" onClick={() => moveMonth(1)}>Next</button>
          </div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="calendar-grid">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
            <div className="calendar-weekday" key={day}>{day}</div>
          ))}
          {days.map((day, index) => {
            if (!day) return <div className="calendar-day empty" key={`empty-${index}`} />;
            const dayKey = day.toISOString().slice(0, 10);
            const dayTasks = tasks.filter((task) =>
              task.dueDate?.slice(0, 10) === dayKey,
            );
            return (
              <article className="calendar-day" key={dayKey}>
                <span className="calendar-date">{day.getDate()}</span>
                {dayTasks.map((task) => (
                  <div className={`calendar-task priority-${task.priority.toLowerCase()}`} key={task.id}>
                    {task.title}
                  </div>
                ))}
              </article>
            );
          })}
        </div>
      </section>
    </main>
  );
}
