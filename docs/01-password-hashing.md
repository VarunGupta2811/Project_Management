# Password Hashing

TaskFlow uses bcrypt with a work factor of 12. Passwords are never stored or logged in plaintext.

When a password is created or reset, the server:

1. Applies bcrypt hashing.
2. Stores only the resulting hash.
3. Verifies login attempts with bcrypt comparison.

Hash work factors make brute-force guessing more expensive. Password-reset and registration flows never expose the original password.
