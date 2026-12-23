CREATE OR REPLACE FUNCTION prevent_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit and security logs are append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW EXECUTE FUNCTION prevent_log_mutation();

CREATE TRIGGER security_log_append_only
BEFORE UPDATE OR DELETE ON "SecurityLog"
FOR EACH ROW EXECUTE FUNCTION prevent_log_mutation();
