import { useEffect, useState } from "react";
import { apiRequest, type ApiError } from "../api/client";
import { socket } from "../socket";
import type { Notification } from "../types";

export default function Notifications() {
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    try {
      const result = await apiRequest<{ data: Notification[] }>("/notifications?limit=50");
      setItems(result.data);
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  useEffect(() => {
    void load();
    socket.connect();
    const refresh = () => void load();
    socket.on("notification:created", refresh);
    socket.on("notification:updated", refresh);
    return () => {
      socket.off("notification:created", refresh);
      socket.off("notification:updated", refresh);
      socket.disconnect();
    };
  }, []);

  async function markRead(id: string) {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: "PATCH" });
      await load();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  async function markAllRead() {
    try {
      await apiRequest("/notifications/read-all", { method: "PATCH" });
      await load();
    } catch (requestError) {
      setError((requestError as ApiError).message);
    }
  }

  const unread = items.filter((item) => item.readAt === null).length;

  return (
    <div className="notification-menu">
      <button
        type="button"
        className="notification-button"
        aria-label={`${unread} unread notifications`}
        onClick={() => setOpen((current) => !current)}
      >
        Bell
        {unread > 0 && <span className="notification-count">{unread}</span>}
      </button>
      {open && (
        <div className="notification-panel">
          <div className="notification-heading">
            <strong>Notifications</strong>
            {unread > 0 && (
              <button type="button" onClick={() => void markAllRead()}>Mark all read</button>
            )}
          </div>
          {error && <p className="field-error">{error}</p>}
          {items.length === 0 && <p className="empty-state">No notifications.</p>}
          {items.map((item) => (
            <button
              type="button"
              className={`notification-item ${item.readAt ? "read" : "unread"}`}
              key={item.id}
              onClick={() => void markRead(item.id)}
            >
              <span>{String(item.payload.message ?? item.type)}</span>
              <small>{new Date(item.createdAt).toLocaleString()}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
