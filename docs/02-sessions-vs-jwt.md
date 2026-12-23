# Sessions and JWT

TaskFlow primarily uses server-side Express sessions stored in Redis. A session ID identifies the server-side session, supports logout-all, and can be revoked by database state.

JWT access tokens are an optional module. They are short-lived, issued for 15 minutes, and refresh tokens are stored only as hashes and rotated after use.

Sessions are stateful and easy to revoke. JWTs are useful when a short-lived bearer token is needed, but revocation and compromise require additional controls.
