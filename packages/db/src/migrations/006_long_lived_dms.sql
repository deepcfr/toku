-- allow long-lived 1:1 direct messages without forced room expiry
ALTER TABLE rooms
  ALTER COLUMN expires_at DROP NOT NULL;

ALTER TABLE rooms
  ADD COLUMN IF NOT EXISTS is_dm BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE rooms
SET is_dm = TRUE
WHERE token LIKE 'dm_%' AND is_dm = FALSE;
