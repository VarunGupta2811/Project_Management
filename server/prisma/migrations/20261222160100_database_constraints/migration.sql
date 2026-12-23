ALTER TABLE "TaskDependency"
ADD CONSTRAINT "TaskDependency_no_self_reference"
CHECK ("taskId" <> "dependsOnId");

ALTER TABLE "TimeEntry"
ADD CONSTRAINT "TimeEntry_positive_minutes"
CHECK ("minutes" > 0);

ALTER TABLE "Attachment"
ADD CONSTRAINT "Attachment_positive_size"
CHECK ("size" >= 0);
