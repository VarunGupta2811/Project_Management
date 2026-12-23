<div align="center">

# ✅ TaskFlow

**A full-stack project management platform built to teach modern web development, security, databases, real-time systems, testing, and DevOps**

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=20232A)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-ORM-2D3748?logo=prisma&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-Realtime-010101?logo=socketdotio&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-Testing-6E9F18?logo=vitest&logoColor=white)
![Playwright](https://img.shields.io/badge/Playwright-E2E-45BA4B?logo=playwright&logoColor=white)

[Features](#-features) • [Architecture](#-architecture) • [Tech Stack](#-tech-stack) • [Quick Start](#-quick-start) • [API](#-api-documentation) • [Testing](#-testing) • [Roadmap](#-roadmap)

</div>

---

## 🎯 Overview

**TaskFlow** is a learning-focused project management application where teams organize work into workspaces, projects, and tasks. It demonstrates how a realistic full-stack application combines:

- Session authentication and CSRF protection
- OTP registration and password reset
- JWT, TOTP, and OAuth-ready authentication modules
- Role-based authorization
- PostgreSQL integrity and Prisma migrations
- Redis-backed sessions and caching
- Real-time board and notification updates
- File attachments
- CSV/PDF reports
- Calendar, search, and Kanban views
- Docker-based local development
- Unit, API, and browser tests

> TaskFlow is designed as an educational application, not a commercial or production-grade SaaS platform.

---

## ✨ Features

### 🔐 Authentication and Accounts

- Email/password registration
- Six-digit email OTP verification
- Redis-backed OTP pending registration
- Server-side sessions with CSRF protection
- Secure password hashing with bcrypt
- Forgot-password and password-reset OTP flow
- Logout and logout-all
- Temporary account lockout after failed login attempts
- TOTP setup and verification routes
- JWT access tokens and rotating refresh-token support
- OAuth provider structure for Google and GitHub

### 🏢 Workspaces and Projects

- Workspace creation and membership
- Workspace invitation flow
- Workspace and project contextual roles
- Project creation, update, archive, and soft delete
- Project join requests
- Manager approval and project membership workflows

### ✅ Tasks and Collaboration

- Task creation and editing
- Assignees, due dates, priorities, labels, and status
- Subtasks
- Task dependencies
- Review-to-Done approval protection
- Task comments
- Attachment upload, download, and deletion
- Time-entry database support

### 🗂️ Views and Productivity

- Kanban board with drag-and-drop
- Task detail modal
- Calendar view for due dates
- Search and status filtering
- Project metrics and completion percentage
- CSV task export
- PDF project report export

### 🔔 Real-Time and Notifications

- Socket.IO live task events
- Live comment events
- Live attachment events
- In-app notifications
- Project and task room authorization

### 🛡️ Security and Accountability

- HTTP security headers through Helmet
- CORS allow-list configuration
- Redis-backed authentication rate limiting
- HTTP-only, SameSite cookies
- CSRF mutation protection
- Hashed OTP and refresh-token storage
- Append-only audit-log database model
- Security-event logging
- Spreadsheet formula neutralization in CSV exports
- Upload MIME allow-list and 10 MB size limit

---

## 🧱 Architecture

```text
Browser
  ├── React 19 + Vite
  ├── Zustand
  ├── React Router
  ├── React Hook Form + Zod
  └── Socket.IO Client
           │
           ▼
Express REST API
  ├── Sessions / CSRF
  ├── Zod validation
  ├── RBAC middleware
  ├── Prisma ORM
  ├── Socket.IO server
  ├── Notification logic
  └── Report/export services
           │
     ┌─────┴─────┬────────────┐
     ▼           ▼            ▼
PostgreSQL    Redis       Local storage
  Data       Sessions      Attachments
  Audit       Cache
             Rate limits
```

### Repository Layout

```text
TaskFlow/
├── .github/workflows/
│   └── ci.yml
├── client/
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── features/
│   │   ├── hooks/
│   │   ├── pages/
│   │   └── store/
│   └── Dockerfile
├── docs/
├── e2e/
├── server/
│   ├── prisma/
│   │   ├── migrations/
│   │   ├── schema.prisma
│   │   └── seed.ts
│   ├── src/
│   │   ├── config/
│   │   ├── middleware/
│   │   ├── modules/
│   │   └── utils/
│   └── Dockerfile
├── docker-compose.yml
└── README.md
```

---

## 🛠️ Tech Stack

| Area | Technology | Purpose |
|---|---|---|
| Frontend | React 19 | Interactive UI |
| Build | Vite | Development server and bundling |
| Language | TypeScript | Shared static typing |
| Routing | React Router | Client-side navigation |
| State | Zustand | Authentication and global state |
| Styling | CSS | Responsive Warm Slate design system |
| Forms | React Hook Form + Zod | Form state and validation |
| Drag and Drop | dnd-kit | Kanban interactions |
| Backend | Node.js + Express 5 | REST API and HTTP server |
| Database | PostgreSQL 16 | Relational persistence |
| ORM | Prisma 6 | Queries and migrations |
| Cache/Sessions | Redis 7 | Sessions and rate limiting |
| Real-Time | Socket.IO | Live updates |
| Email | Nodemailer + SMTP | OTP and notification email |
| Uploads | Multer | Attachment validation and storage |
| Reporting | PDFKit | PDF project reports |
| API Docs | Swagger UI Express | Interactive API documentation |
| Unit Tests | Vitest | Utility, schema, and service tests |
| API Tests | Supertest | HTTP endpoint testing |
| E2E Tests | Playwright + Chromium | Browser workflow testing |
| Containers | Docker Compose | Local infrastructure |
| CI | GitHub Actions | Build and test automation |

---

## 🚀 Quick Start

### Prerequisites

- Node.js 22+
- npm
- Docker Desktop
- Windows with WSL for Docker Desktop

### 1. Start infrastructure

```powershell
cd C:\Users\ASHISH\OneDrive\Desktop\TaskFlow
npm run docker:up
```

The Compose services include:

- PostgreSQL on `5432`
- Redis on `6379`
- Optional MinIO on `9000` and `9001`

### 2. Configure environment

Copy the example environment file and add local secrets:

```powershell
copy .env.example .env
copy .env.example server\.env
```

Minimum local values:

```env
NODE_ENV=development
PORT=4000
CLIENT_ORIGIN=http://localhost:5173

DATABASE_URL=postgresql://taskflow:taskflow@localhost:5432/taskflow
REDIS_URL=redis://localhost:6379

SESSION_SECRET=replace-with-a-long-random-secret
JWT_SECRET=replace-with-a-long-random-jwt-secret
```

Gmail SMTP:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-gmail-app-password
EMAIL_FROM=TaskFlow <your-email@gmail.com>
```

Do not commit real secrets. Use a Gmail app password instead of the normal account password.

### 3. Install dependencies

```powershell
npm install
npm run prisma:generate --workspace server
npm run prisma:migrate --workspace server
```

### 4. Run the app

```powershell
npm run dev
```

Open:

- Application: http://localhost:5173
- API health: http://localhost:4000/api/v1/health
- Swagger docs: http://localhost:4000/api/docs/

---

## 📖 API Documentation

Swagger UI is available at:

```text
http://localhost:4000/api/docs/
```

Core API groups include:

- `/api/v1/auth/*`
- `/api/v1/workspaces/*`
- `/api/v1/projects/*`
- `/api/v1/tasks/*`
- `/api/v1/notifications/*`
- `/api/v1/search`

State-changing requests require a valid session and `X-CSRF-Token` header.

---

## 🧪 Testing

### Unit and schema tests

```powershell
npm run test
```

### Playwright E2E tests

Install Chromium once:

```powershell
npm run test:e2e:install
```

Run browser tests:

```powershell
npm run test:e2e
```

### Build

```powershell
npm run build
```

---

## 🔒 Security

TaskFlow demonstrates several security patterns:

- bcrypt password hashing
- Hashed OTP storage
- Redis-backed sessions
- Session revocation
- CSRF tokens on mutations
- HttpOnly and SameSite cookies
- Account lockout
- Contextual role authorization
- JWT refresh rotation
- TOTP enrollment and verification
- Password reset session invalidation
- CSV formula-injection neutralization
- Upload MIME allow-list
- Upload file-size limits
- Audit and security log models

For a local learning environment, use development secrets only. Never commit real SMTP passwords, JWT secrets, OAuth credentials, or refresh tokens.

---

## 📚 Learning Documentation

Concept notes are available in the [`docs/`](./docs) directory:

- Password hashing
- Sessions versus JWT
- CSRF
- RBAC
- OTP and 2FA
- Rate limiting
- Transactions and task transitions
- WebSockets
- Queues and email
- Testing
- Attachments
- Reports and search

---

## 🗺️ Roadmap

### Implemented

- [x] Authentication and OTP
- [x] Server-side sessions
- [x] CSRF protection
- [x] Workspaces and projects
- [x] Task CRUD and subtasks
- [x] Kanban board
- [x] Comments
- [x] Attachments
- [x] Notifications
- [x] Socket.IO updates
- [x] Dashboard metrics
- [x] Calendar
- [x] Search
- [x] CSV and PDF reports
- [x] Swagger UI
- [x] Vitest and Playwright
- [x] GitHub Actions CI
- [x] Docker Compose

### Optional

- [ ] MinIO S3 migration
- [ ] BullMQ background workers
- [ ] Deadline reminder jobs
- [ ] OAuth Google callback credentials
- [ ] OAuth GitHub callback credentials
- [ ] Gantt/timeline view
- [ ] Rich text comments
- [ ] Production deployment
- [ ] Expanded API test coverage

---

## ⚠️ Known Local Limitations

- MinIO is configured for future object-storage migration but is not currently required for local attachments.
- Google and GitHub OAuth routes require provider credentials.
- Mailpit was removed after Gmail SMTP was configured.
- The JWT and TOTP modules are separate learning features and require further production hardening.
- The project is intended for local educational use, not public customer data or high-availability deployment.

---

## 📄 License

Add a license before public distribution if this repository is meant to be reused or contributed to.

---

<div align="center">

Built for learning modern full-stack development with **TypeScript, React, Node.js, PostgreSQL, Redis, Docker, and real-time systems**.

</div>
