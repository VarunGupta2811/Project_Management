# Testing

TaskFlow uses:

- Vitest for utility, schema, and service tests
- Supertest for API tests
- Playwright for browser end-to-end tests
- PostgreSQL, Redis, and Mailpit or SMTP as external test dependencies

Tests should cover authentication, CSRF rejection, role authorization, task transitions, attachment validation, migrations, and major browser flows.
