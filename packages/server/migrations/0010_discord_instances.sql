-- The match a Discord Activity session (one voice channel's run of the game) is playing: whoever opens the Activity in that
-- session is taken to it. The instance id comes from Discord and is only known to the people in the session.
CREATE TABLE discord_instances (
  instance_id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  created_by TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_discord_instances_match ON discord_instances(match_id);
