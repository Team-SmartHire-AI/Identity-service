CREATE FUNCTION invalidate_user_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role IS DISTINCT FROM NEW.role OR
     (OLD.status = 'ACTIVE' AND NEW.status <> 'ACTIVE') THEN
    NEW.token_version := GREATEST(OLD.token_version + 1, NEW.token_version);
    UPDATE refresh_tokens SET revoked_at = now(), updated_at = now()
      WHERE user_id = OLD.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invalidate_user_sessions
BEFORE UPDATE OF status, role ON users
FOR EACH ROW EXECUTE FUNCTION invalidate_user_sessions();
