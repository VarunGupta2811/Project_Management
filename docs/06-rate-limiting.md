# Rate Limiting

TaskFlow uses Redis-backed rate limiting for authentication and security-sensitive API routes.

The application should tune limits differently for development and production. Login, registration, OTP, reset, and refresh endpoints are especially important to limit because they are vulnerable to brute-force abuse.
