# CSRF Protection

TaskFlow uses cookie-paired CSRF protection. State-changing API requests must include the `X-CSRF-Token` header.

The session cookie identifies the browser session, while the CSRF cookie and header prove that the request belongs to a browser page with access to the generated token.

GET, HEAD, and OPTIONS requests do not require CSRF mutation checks. POST, PATCH, PUT, and DELETE routes use the CSRF middleware.
