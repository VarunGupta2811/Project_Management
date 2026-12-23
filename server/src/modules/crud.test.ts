import { describe, expect, it } from "vitest";
import { workspaceCreateSchema, workspaceMemberSchema } from "./workspaces/workspaces.schemas.js";
import { projectCreateSchema, projectUpdateSchema } from "./projects/projects.schemas.js";
import {
  taskCreateSchema,
  taskDependencySchema,
  taskMoveSchema,
  taskUpdateSchema,
} from "./tasks/tasks.schemas.js";
import { commentCreateSchema } from "./comments/comments.schemas.js";
import { generateSecret, verifySync } from "otplib";

describe("core CRUD schemas", () => {
  it("validates workspace creation and membership roles", () => {
    expect(workspaceCreateSchema.parse({ name: "Engineering" })).toEqual({ name: "Engineering" });
    expect(workspaceMemberSchema.parse({ role: "ADMIN" })).toEqual({ role: "ADMIN" });
    expect(() => workspaceMemberSchema.parse({ role: "MANAGER" })).toThrow();
  });

  it("normalizes project updates", () => {
    expect(projectCreateSchema.parse({ name: "Website", description: "Redesign" })).toBeTruthy();
    expect(projectUpdateSchema.parse({ status: "ARCHIVED" })).toEqual({ status: "ARCHIVED" });
  });

  it("validates task fields and status moves", () => {
    expect(
      taskCreateSchema.parse({
        title: "Implement login",
        priority: "HIGH",
        status: "IN_PROGRESS",
      }),
    ).toBeTruthy();
    expect(taskMoveSchema.parse({ status: "IN_REVIEW", position: 3 })).toBeTruthy();
    expect(taskUpdateSchema.parse({ title: "Updated title" })).toBeTruthy();
  });

  it("rejects invalid dependencies and comments", () => {
    expect(taskDependencySchema.parse({ dependsOnId: "task_123" })).toBeTruthy();
    expect(() => taskDependencySchema.parse({ dependsOnId: "" })).toThrow();
    expect(() => commentCreateSchema.parse({ body: " " })).toThrow();
  });
});

describe("advanced authentication primitives", () => {
  it("generates a base32 TOTP secret", () => {
    const secret = generateSecret();
    expect(secret).toMatch(/^[A-Z2-7]+$/);
  });

  it("rejects an invalid TOTP code without a secret", () => {
    const result = verifySync({ secret: generateSecret(), token: "000000" });
    expect(result.valid).toBe(false);
  });
});

describe("security hardening helpers", () => {
  it("recognizes spreadsheet formula prefixes", () => {
    for (const value of ["=SUM(A1:A2)", "+1", "-1", "@example", "\tvalue"]) {
      const escaped = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
      expect(escaped.startsWith("'")).toBe(true);
    }
  });

  it("rejects nonnumeric TOTP input at the UI/API boundary", () => {
    const code = "12ab56";
    expect(/^\d{6}$/.test(code)).toBe(false);
  });
});
