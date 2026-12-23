# Queues and Email

Slow notification work should leave the request lifecycle and run in background jobs. BullMQ and Redis are prepared in the specification for queued email and reminders.

Development SMTP currently uses Gmail or local fallback SMTP configuration. OTP delivery must never expose the code in application logs or API responses.
