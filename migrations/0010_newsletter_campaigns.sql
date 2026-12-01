-- A campaign snapshots its active recipients so every bounded invocation can
-- continue the same delivery set without relying on the current newest rows.
CREATE TABLE IF NOT EXISTS newsletter_campaigns (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  lease_token TEXT,
  lease_until TEXT,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS newsletter_deliveries (
  campaign_id TEXT NOT NULL REFERENCES newsletter_campaigns(id) ON DELETE CASCADE,
  subscriber_id TEXT NOT NULL REFERENCES newsletter_subscribers(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'skipped', 'uncertain')),
  claim_token TEXT,
  claimed_at TEXT,
  error TEXT,
  PRIMARY KEY (campaign_id, subscriber_id)
);

CREATE INDEX IF NOT EXISTS idx_newsletter_deliveries_queue
ON newsletter_deliveries (campaign_id, status, subscriber_id);

-- Campaign creation and its recipient snapshot are one SQLite statement.
-- A resumed or completed campaign must never acquire later subscribers.
CREATE TRIGGER IF NOT EXISTS newsletter_snapshot_recipients
AFTER INSERT ON newsletter_campaigns
BEGIN
  INSERT INTO newsletter_deliveries (campaign_id, subscriber_id, status)
  SELECT NEW.id, id, 'queued' FROM newsletter_subscribers WHERE status = 'active';
END;
