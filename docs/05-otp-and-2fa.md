# OTP and Two-Factor Authentication

Registration and password-reset OTPs contain six digits and expire after 10 minutes.

Registration OTPs are stored as hashes in Redis with a maximum of five attempts. Password-reset OTPs are stored hashed in PostgreSQL, limited by expiry and attempt count, and consumed after use.

TOTP is implemented with authenticator-app compatible secrets and QR enrollment. When enabled, login requires both password verification and TOTP verification.
