-- Additive and idempotent. Stores player chat reports for moderation and
-- automatic chat muting after independent reports.
CREATE TABLE IF NOT EXISTS chat_reports (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  "reporterId" uuid NOT NULL,
  "targetUserId" uuid NOT NULL,
  "lobbyCode" varchar(6) NOT NULL,
  reason varchar(32) NOT NULL,
  "messageExcerpt" varchar(500) NULL,
  "createdAt" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "IDX_chat_reports_target_created"
  ON chat_reports ("targetUserId", "createdAt");
