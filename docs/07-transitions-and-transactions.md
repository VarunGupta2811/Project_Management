# Task Transitions and Transactions

TaskFlow separates status movement from approval. Members can move tasks between normal workflow states, but only an approved manager action can move a task to Done.

Password reset and other writes spanning multiple database tables use PostgreSQL transactions. This prevents partial updates such as changing a password while leaving sessions or OTP state inconsistent.
