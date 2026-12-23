# WebSockets

Socket.IO provides live updates for tasks, comments, notifications, and attachments.

The server authenticates the Express session before accepting a connection. Project and task room joins are authorized against workspace and project membership.

The board refreshes through live events after server mutations. Socket.IO uses the same origin in development through the Vite proxy.
