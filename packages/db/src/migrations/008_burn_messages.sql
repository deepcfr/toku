-- Track burn-after-read messages so ciphertext deletes after final delivery ACK
ALTER TABLE room_messages
  ADD COLUMN IF NOT EXISTS burn_after_read BOOLEAN NOT NULL DEFAULT FALSE;
