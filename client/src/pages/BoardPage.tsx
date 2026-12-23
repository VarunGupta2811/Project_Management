import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
  useDroppable,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { apiRequest, getCsrfToken, type ApiError } from "../api/client";
import { socket } from "../socket";
import Notifications from "../components/Notifications";
import type {
  Comment,
  Attachment,
  Project,
  ProjectMember,
  ProjectMetrics,
  Task,
  TaskStatus,
} from "../types";

const columns: Array<{ status: TaskStatus; title: string }> = [
  { status: "TODO", title: "To Do" },
  { status: "IN_PROGRESS", title: "In Progress" },
  { status: "IN_REVIEW", title: "In Review" },
  { status: "DONE", title: "Done" },
];

function TaskCard({ task, onOpen }: { task: Task; onOpen: (task: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: task.id });
  return (
    <article
      ref={setNodeRef}
      className="task-card"
      style={{ transform: CSS.Transform.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(task)}
    >
      <span className={`priority priority-${task.priority.toLowerCase()}`}>{task.priority}</span>
      <h3>{task.title}</h3>
      {task.description && <p>{task.description}</p>}
    </article>
  );
}

function KanbanColumn({
  status,
  title,
  tasks,
  onOpen,
}: {
  status: TaskStatus;
  title: string;
  tasks: Task[];
  onOpen: (task: Task) => void;
}) {
  const { setNodeRef } = useDroppable({ id: status });

  return (
    <section className="kanban-column" ref={setNodeRef} id={status}>
      <header>
        <h2>{title}</h2>
        <span>{tasks.length}</span>
      </header>
      <SortableContext
        id={status}
        items={tasks.map((task) => task.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="task-list" data-status={status}>
          {tasks.map((task) => (
            <TaskCard task={task} onOpen={onOpen} key={task.id} />
          ))}
        </div>
      </SortableContext>
    </section>
  );
}

function TaskDetailModal({
  taskId,
  projectId,
  onClose,
  onChanged,
}: {
  taskId: string;
  projectId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [task, setTask] = useState<Task | null>(null);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<Task["priority"]>("MEDIUM");
  const [comment, setComment] = useState("");
  const [subtaskTitle, setSubtaskTitle] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const [detail, project, attachmentResult] = await Promise.all([
        apiRequest<Task>(`/tasks/${taskId}`),
        apiRequest<Project & { members: ProjectMember[] }>(`/projects/${projectId}`),
        apiRequest<{ data: Attachment[] }>(`/tasks/${taskId}/attachments`),
      ]);
      setTask(detail);
      setTitle(detail.title);
      setDescription(detail.description ?? "");
      setAssigneeId(detail.assigneeId ?? "");
      setDueDate(detail.dueDate ? detail.dueDate.slice(0, 10) : "");
      setPriority(detail.priority);
      setMembers(project.members);
      setAttachments(attachmentResult.data);
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  useEffect(() => {
    void load();
    socket.connect();
    socket.emit("join:task", { taskId });
    const refreshComment = () => void load();
    socket.on("comment:created", refreshComment);
    socket.on("task:updated", refreshComment);
    socket.on("attachment:added", refreshComment);
    socket.on("attachment:deleted", refreshComment);
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      socket.off("comment:created", refreshComment);
      socket.off("task:updated", refreshComment);
      socket.off("attachment:added", refreshComment);
      socket.off("attachment:deleted", refreshComment);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [taskId]);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await apiRequest<Task>(`/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: title.trim(),
          description,
          assigneeId: assigneeId || null,
          dueDate: dueDate ? new Date(`${dueDate}T23:59:59.000Z`).toISOString() : null,
          priority,
        }),
      });
      await load();
      onChanged();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  async function addComment(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await apiRequest<Comment>(`/tasks/${taskId}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: comment }),
      });
      setComment("");
      await load();
      onChanged();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  async function addSubtask(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await apiRequest<Task>(`/projects/${projectId}/tasks`, {
        method: "POST",
        body: JSON.stringify({ title: subtaskTitle, parentId: taskId }),
      });
      setSubtaskTitle("");
      await load();
      onChanged();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  async function uploadAttachment(file: File) {
    setError("");
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const headers = new Headers();
      const csrfToken = getCsrfToken();
      if (csrfToken) headers.set("X-CSRF-Token", csrfToken);
      const response = await fetch(`/api/v1/tasks/${taskId}/attachments`, {
        method: "POST",
        body: formData,
        headers,
        credentials: "include",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({ message: "Upload failed." }));
        throw body;
      }
      await load();
      onChanged();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    } finally {
      setUploading(false);
    }
  }

  async function deleteAttachment(attachmentId: string) {
    setError("");
    try {
      await apiRequest(`/attachments/${attachmentId}`, { method: "DELETE" });
      await load();
      onChanged();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  if (!task) {
    return (
      <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
        <section className="task-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
          <p>Loading task...</p>
        </section>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="task-modal" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <header className="task-modal-header">
          <div>
            <span className="eyebrow">Task details</span>
            <h2>{task.title}</h2>
          </div>
          <button type="button" className="modal-close" aria-label="Close" onClick={onClose}>×</button>
        </header>
        {error && <p className="board-error" role="alert">{error}</p>}
        <div className="task-modal-grid">
          <form className="task-detail-form" onSubmit={save}>
            <label htmlFor="task-title">Title</label>
            <input id="task-title" value={title} onChange={(event) => setTitle(event.target.value)} required />

            <label htmlFor="task-description">Description</label>
            <textarea
              id="task-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={5}
            />

            <div className="detail-fields">
              <div>
                <label htmlFor="task-assignee">Assignee</label>
                <select id="task-assignee" value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)}>
                  <option value="">Unassigned</option>
                  {members.map((member) => (
                    <option value={member.userId} key={member.userId}>{member.user.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="task-due">Due date</label>
                <input id="task-due" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
              </div>
              <div>
                <label htmlFor="task-priority">Priority</label>
                <select
                  id="task-priority"
                  value={priority}
                  onChange={(event) => setPriority(event.target.value as Task["priority"])}
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>
            </div>
            <button type="submit" className="primary-button">Save task</button>
          </form>

          <aside className="task-detail-side">
            <section>
              <h3>Subtasks</h3>
              <div className="subtask-list">
                {(task.subtasks ?? []).map((subtask) => (
                  <div className="subtask-row" key={subtask.id}>
                    <span>{subtask.title}</span>
                    <small>{subtask.status}</small>
                  </div>
                ))}
                {(task.subtasks ?? []).length === 0 && <p className="empty-state">No subtasks.</p>}
              </div>
              <form className="subtask-form" onSubmit={addSubtask}>
                <input
                  value={subtaskTitle}
                  onChange={(event) => setSubtaskTitle(event.target.value)}
                  placeholder="Add a subtask"
                  aria-label="Subtask title"
                  required
                />
                <button type="submit" disabled={subtaskTitle.trim().length === 0}>Add</button>
              </form>
            </section>

            <section>
              <h3>Attachments</h3>
              <div className="attachment-list">
                {attachments.map((attachment) => (
                  <div className="attachment-row" key={attachment.id}>
                    <a
                      href={`/api/v1/attachments/${attachment.id}/download`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {attachment.fileKey}
                    </a>
                    <span>{Math.ceil(attachment.size / 1024)} KB</span>
                    <button
                      type="button"
                      className="attachment-delete"
                      onClick={() => void deleteAttachment(attachment.id)}
                      aria-label={`Delete ${attachment.fileKey}`}
                    >
                      Delete
                    </button>
                  </div>
                ))}
                {attachments.length === 0 && <p className="empty-state">No attachments.</p>}
              </div>
              <label className="upload-label" htmlFor={`attachment-${taskId}`}>
                {uploading ? "Uploading..." : "Choose a file"}
              </label>
              <input
                id={`attachment-${taskId}`}
                className="upload-input"
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.txt,.csv,.png,.jpg,.jpeg,.webp"
                disabled={uploading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadAttachment(file);
                  event.target.value = "";
                }}
              />
            </section>

            <section>
              <h3>Comments</h3>
              <div className="comment-list">
                {(task.comments ?? []).map((item) => (
                  <article className="comment-item" key={item.id}>
                    <strong>{item.author.name}</strong>
                    <p>{item.body}</p>
                    <small>{new Date(item.createdAt).toLocaleString()}</small>
                  </article>
                ))}
                {(task.comments ?? []).length === 0 && <p className="empty-state">No comments yet.</p>}
              </div>
              <form className="comment-form" onSubmit={addComment}>
                <textarea
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Write a comment"
                  rows={3}
                  required
                />
                <button type="submit" disabled={comment.trim().length === 0}>Comment</button>
              </form>
            </section>
          </aside>
        </div>
      </section>
    </div>
  );
}

export default function BoardPage() {
  const { projectId } = useParams();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [metrics, setMetrics] = useState<ProjectMetrics | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [error, setError] = useState("");
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  async function load() {
    try {
      const params = new URLSearchParams({ limit: "100" });
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      const [taskResult, metricsResult] = await Promise.all([
        apiRequest<{ data: Task[] }>(`/projects/${projectId}/tasks?${params.toString()}`),
        apiRequest<ProjectMetrics>(`/projects/${projectId}/metrics`),
      ]);
      setTasks(taskResult.data);
      setMetrics(metricsResult);
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  useEffect(() => {
    if (!projectId) return;
    void load();
    socket.connect();
    socket.emit("join:project", { projectId });
    const refreshBoard = () => void load();
    socket.on("task:created", refreshBoard);
    socket.on("task:updated", refreshBoard);
    socket.on("task:moved", refreshBoard);
    socket.on("task:deleted", refreshBoard);
    socket.on("task:commented", refreshBoard);
    return () => {
      socket.off("task:created", refreshBoard);
      socket.off("task:updated", refreshBoard);
      socket.off("task:moved", refreshBoard);
      socket.off("task:deleted", refreshBoard);
      socket.off("task:commented", refreshBoard);
    };
  }, [projectId, search, statusFilter]);

  async function createTask(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await apiRequest<Task>(`/projects/${projectId}/tasks`, {
        method: "POST",
        body: JSON.stringify({ title, priority: "MEDIUM" }),
      });
      setTitle("");
      await load();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  async function onDragEnd(event: DragEndEvent) {
    const taskId = String(event.active.id);
    const overId = String(event.over?.id ?? "");
    const targetTask = tasks.find((item) => item.id === overId);
    const targetColumn = targetTask?.status ?? (
      columns.find((column) => column.status === overId)?.status ?? ""
    );
    if (!columns.some((column) => column.status === targetColumn)) return;
    const task = tasks.find((item) => item.id === taskId);
    if (!task || task.status === targetColumn) return;
    if (targetColumn === "DONE") {
      setError("Tasks must enter Done through manager approval.");
      return;
    }
    setTasks((current) =>
      current.map((item) => item.id === taskId ? { ...item, status: targetColumn as TaskStatus } : item),
    );
    try {
      await apiRequest(`/tasks/${taskId}/move`, {
        method: "PATCH",
        body: JSON.stringify({
          status: targetColumn,
          position: tasks.filter((item) => item.status === targetColumn).length,
        }),
      });
    } catch (requestError) {
      setError((requestError as ApiError).message);
      await load();
    }
  }

  const tasksByStatus = useMemo(
    () => Object.fromEntries(columns.map((column) => [
      column.status,
      tasks.filter((task) => task.status === column.status),
    ])) as Record<TaskStatus, Task[]>,
    [tasks],
  );

  return (
    <main className="app-shell board-shell">
      <header className="topbar">
        <strong>TaskFlow</strong>
        <div className="topbar-actions">
          <nav><Link to="/workspaces">Workspaces</Link></nav>
          <Notifications />
        </div>
      </header>
      <section className="board-toolbar">
        <div>
          <span className="eyebrow">Project board</span>
          <h1>Tasks</h1>
        </div>
        <div className="board-actions">
          <form className="task-create" onSubmit={createTask}>
            <input
              aria-label="Task title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Add a task"
            />
            <button type="submit" disabled={title.trim().length === 0}>Add</button>
          </form>
          <div className="report-actions">
            <Link to={`/projects/${projectId}/calendar`}>Calendar</Link>
            <a href={`/api/v1/projects/${projectId}/tasks.csv`} target="_blank" rel="noreferrer">CSV</a>
            <a href={`/api/v1/projects/${projectId}/report.pdf`} target="_blank" rel="noreferrer">PDF</a>
          </div>
        </div>
      </section>
      <section className="board-filters" aria-label="Board filters">
        <label htmlFor="board-search">Search</label>
        <input
          id="board-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Title or description"
        />
        <label htmlFor="board-status">Status</label>
        <select id="board-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="">All statuses</option>
          <option value="TODO">To Do</option>
          <option value="IN_PROGRESS">In Progress</option>
          <option value="IN_REVIEW">In Review</option>
          <option value="DONE">Done</option>
        </select>
      </section>
      {metrics && (
        <section className="metrics-grid" aria-label="Project metrics">
          <article><span>Total</span><strong>{metrics.total}</strong></article>
          <article><span>To do</span><strong>{metrics.todo}</strong></article>
          <article><span>In progress</span><strong>{metrics.inProgress}</strong></article>
          <article><span>In review</span><strong>{metrics.inReview}</strong></article>
          <article><span>Done</span><strong>{metrics.done}</strong></article>
          <article><span>Overdue</span><strong>{metrics.overdue}</strong></article>
          <article><span>Complete</span><strong>{metrics.completionPercent}%</strong></article>
        </section>
      )}
      {error && <p className="board-error" role="alert">{error}</p>}
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragEnd={onDragEnd}>
        <div className="kanban-board">
          {columns.map((column) => (
            <KanbanColumn
              status={column.status}
              title={column.title}
              tasks={tasksByStatus[column.status]}
              onOpen={(task) => setSelectedTaskId(task.id)}
              key={column.status}
            />
          ))}
        </div>
      </DndContext>
      {selectedTaskId && projectId && (
        <TaskDetailModal
          taskId={selectedTaskId}
          projectId={projectId}
          onClose={() => setSelectedTaskId(null)}
          onChanged={() => void load()}
        />
      )}
    </main>
  );
}
