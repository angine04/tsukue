-- Keep old HASH_SALT-bound consent while the application migrates it. The
-- stored hash alone cannot identify its owner, but retained encrypted copies
-- may recover it; unresolved rows continue to block notification delivery.
ALTER TABLE comment_notification_optouts RENAME TO comment_notification_optouts_legacy;

-- New identities are keyed from EMAIL_ENCRYPTION_KEY with a domain-separated
-- HMAC. They survive HASH_SALT rotation and preserve both existing scopes.
CREATE TABLE comment_notification_optouts (
  email_hash TEXT NOT NULL,
  scope TEXT NOT NULL,
  thread_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (email_hash, scope, thread_id)
);
