ALTER TABLE `builders` ADD `first_published_at` integer;--> statement-breakpoint
ALTER TABLE `projects` ADD `first_published_at` integer;
--> statement-breakpoint
-- A project created during approval has a matching reviewed timestamp. Never
-- treat a later approved alias or a builder's draft creation as its first day.
UPDATE projects
SET first_published_at = CASE
  WHEN EXISTS (
    SELECT 1 FROM submissions
    WHERE project_id=projects.id AND status='approved' AND reviewed_at=projects.created_at
  ) THEN created_at
  WHEN NOT EXISTS (
    SELECT 1 FROM publication_changes WHERE kind='project' AND target=projects.id
      AND operation IN ('withdraw','restore') AND status='approved'
  ) THEN published_at
END;
--> statement-breakpoint
UPDATE builders SET first_published_at=published_at
WHERE NOT EXISTS (
  SELECT 1 FROM publication_changes WHERE kind='builder' AND target=builders.id
    AND operation IN ('withdraw','restore') AND status='approved'
);
--> statement-breakpoint
-- Capture initial publication in the same write as the visibility transition.
-- NULL on a previously withdrawn legacy listing means its first date is unknown.
CREATE TRIGGER project_first_insert AFTER INSERT ON projects
WHEN NEW.published_at IS NOT NULL AND NEW.first_published_at IS NULL
BEGIN
  UPDATE projects SET first_published_at=NEW.published_at WHERE id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER project_first_publish AFTER UPDATE OF published_at ON projects
WHEN NEW.published_at IS NOT NULL AND OLD.published_at IS NULL AND NEW.first_published_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM publication_changes WHERE kind='project' AND target=NEW.id
      AND operation IN ('withdraw','restore') AND status='approved'
  )
BEGIN
  UPDATE projects SET first_published_at=NEW.published_at WHERE id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER builder_first_insert AFTER INSERT ON builders
WHEN NEW.published_at IS NOT NULL AND NEW.first_published_at IS NULL
BEGIN
  UPDATE builders SET first_published_at=NEW.published_at WHERE id=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER builder_first_publish AFTER UPDATE OF published_at ON builders
WHEN NEW.published_at IS NOT NULL AND OLD.published_at IS NULL AND NEW.first_published_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM publication_changes WHERE kind='builder' AND target=NEW.id
      AND operation IN ('withdraw','restore') AND status='approved'
  )
BEGIN
  UPDATE builders SET first_published_at=NEW.published_at WHERE id=NEW.id;
END;
