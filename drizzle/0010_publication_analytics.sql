CREATE TABLE `discovery_events` (
	`id` text PRIMARY KEY NOT NULL,
	`session_hash` text NOT NULL,
	`kind` text NOT NULL,
	`resource` text NOT NULL,
	`source` text NOT NULL,
	`via` text,
	`occurred` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `discovery_time` ON `discovery_events` (`occurred`);--> statement-breakpoint
CREATE INDEX `discovery_session` ON `discovery_events` (`session_hash`,`occurred`);--> statement-breakpoint
CREATE TABLE `publication_changes` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`target` text NOT NULL,
	`operation` text NOT NULL,
	`patch` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`author` text NOT NULL,
	`created` integer DEFAULT (unixepoch()) NOT NULL,
	`reviewer` text,
	`reviewed` integer,
	`decision_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `publication_pending` ON `publication_changes` (`kind`,`target`) WHERE "publication_changes"."status" = 'pending';--> statement-breakpoint
CREATE INDEX `publication_history` ON `publication_changes` (`kind`,`target`,`reviewed`);
--> statement-breakpoint
-- Keep both sides of a real public credit current, including unlink.
CREATE TRIGGER credit_added AFTER INSERT ON project_builders WHEN NEW.verified_at <= unixepoch()
BEGIN
  UPDATE projects SET updated_at=unixepoch() WHERE id=NEW.project_id;
  UPDATE builders SET updated_at=unixepoch() WHERE id=NEW.builder_id;
END;
--> statement-breakpoint
CREATE TRIGGER credit_verified AFTER UPDATE OF verified_at ON project_builders WHEN OLD.verified_at IS NOT NEW.verified_at
BEGIN
  UPDATE projects SET updated_at=unixepoch() WHERE id=NEW.project_id;
  UPDATE builders SET updated_at=unixepoch() WHERE id=NEW.builder_id;
END;
--> statement-breakpoint
CREATE TRIGGER credit_removed AFTER DELETE ON project_builders WHEN OLD.verified_at <= unixepoch()
BEGIN
  UPDATE projects SET updated_at=unixepoch() WHERE id=OLD.project_id;
  UPDATE builders SET updated_at=unixepoch() WHERE id=OLD.builder_id;
END;
--> statement-breakpoint
CREATE TRIGGER project_listing_changed AFTER UPDATE OF name,tagline,description,published_at ON projects
BEGIN
  UPDATE builders SET updated_at=unixepoch() WHERE id IN
    (SELECT builder_id FROM project_builders WHERE project_id=NEW.id AND verified_at<=unixepoch());
END;
--> statement-breakpoint
CREATE TRIGGER builder_listing_changed AFTER UPDATE OF name,avatar_url,published_at ON builders
WHEN OLD.name IS NOT NEW.name OR OLD.avatar_url IS NOT NEW.avatar_url OR OLD.published_at IS NOT NEW.published_at
BEGIN
  UPDATE projects SET updated_at=unixepoch() WHERE id IN
    (SELECT project_id FROM project_builders WHERE builder_id=NEW.id AND verified_at<=unixepoch());
END;
