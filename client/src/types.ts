export type Workspace = {
  id: string;
  name: string;
  ownerId: string;
  createdAt: string;
};

export type Project = {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED";
  createdAt: string;
};

export type TaskStatus = "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE";

export type Task = {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  position: number;
  dueDate: string | null;
  assigneeId: string | null;
  assignee?: UserSummary | null;
  creator?: UserSummary;
  subtasks?: Task[];
  comments?: Comment[];
};

export type UserSummary = {
  id: string;
  name: string;
  email: string;
};

export type ProjectMember = {
  projectId: string;
  userId: string;
  role: "MANAGER" | "MEMBER" | "VIEWER";
  user: UserSummary;
};

export type Comment = {
  id: string;
  taskId: string;
  authorId: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  author: UserSummary;
};

export type Attachment = {
  id: string;
  taskId: string;
  uploadedBy: string;
  fileKey: string;
  mimeType: string;
  size: number;
  createdAt: string;
};

export type Notification = {
  id: string;
  userId: string;
  type: string;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

export type ProjectMetrics = {
  total: number;
  todo: number;
  inProgress: number;
  inReview: number;
  done: number;
  overdue: number;
  completionPercent: number;
};
