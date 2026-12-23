# Attachments

Attachment uploads validate MIME type and size before storage. Local development stores files outside the source repository and records metadata in PostgreSQL.

Downloads and deletes require task project authorization. Upload filenames are randomized to prevent path guessing or predictable execution paths.

MinIO is the intended S3-compatible production pattern. Before migrating, preserve database metadata and implement object lifecycle cleanup.
