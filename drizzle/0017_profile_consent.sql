ALTER TABLE `claim_requests` ADD `identity_verified_by` text REFERENCES users(id);--> statement-breakpoint
ALTER TABLE `claim_requests` ADD `profile_consented_at` integer;--> statement-breakpoint
ALTER TABLE `project_builders` ADD `credit_id` text;--> statement-breakpoint
ALTER TABLE `project_builders` ADD `public_name` text;--> statement-breakpoint
ALTER TABLE `project_builders` ADD `public_source` text;--> statement-breakpoint
CREATE UNIQUE INDEX `project_credit_id` ON `project_builders` (`credit_id`);
--> statement-breakpoint
-- Neither a historical management grant nor a submitted profile is consent.
-- Preserve the reviewed profile, original publication date and credit evidence.
UPDATE builders SET published_at=NULL WHERE type IS NULL OR type='Person';
--> statement-breakpoint
UPDATE project_builders SET credit_id=lower(hex(randomblob(16))) WHERE verified_at IS NOT NULL;
--> statement-breakpoint
-- A consent decision and its visibility transition are a single D1 statement.
CREATE TRIGGER profile_visibility AFTER UPDATE OF profile_consented_at ON claim_requests
WHEN NEW.builder_id IS NOT NULL AND NEW.profile_consented_at IS NOT OLD.profile_consented_at
BEGIN
  UPDATE publication_changes SET status='rejected', reviewed=unixepoch(), patch=NULL
    WHERE NEW.profile_consented_at IS NULL AND kind='builder' AND target=NEW.builder_id AND status='pending';
  UPDATE builders SET published_at=NEW.profile_consented_at, updated_at=unixepoch()
  WHERE id=NEW.builder_id AND (type IS NULL OR type='Person')
    AND (NEW.profile_consented_at IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM claim_requests WHERE builder_id=NEW.builder_id AND profile_consented_at IS NOT NULL
    ));
END;
--> statement-breakpoint
-- A stale review cannot remove a replacement credit. A failed mutation aborts
-- the decision too. Detached requests continue to use their original target.
CREATE TRIGGER apply_directory_removal AFTER UPDATE OF decision ON web_receipts
WHEN OLD.decision='pending' AND NEW.decision='approved' AND NEW.kind='removal'
BEGIN
  SELECT CASE WHEN NEW.target_type IS NULL OR NEW.target_type NOT IN ('project','builder','credit')
    OR (NEW.target_type='project' AND NOT EXISTS (SELECT 1 FROM projects WHERE id=NEW.target_id))
    OR (NEW.target_type='builder' AND NOT EXISTS (SELECT 1 FROM builders WHERE id=NEW.target_id))
    OR (NEW.target_type='credit' AND NOT EXISTS (SELECT 1 FROM project_builders WHERE credit_id=NEW.target_id))
    THEN RAISE(ABORT,'stale removal target') END;
  UPDATE projects SET published_at=NULL, updated_at=unixepoch()
    WHERE NEW.target_type='project' AND id=NEW.target_id;
  UPDATE claim_requests SET profile_consented_at=NULL, revision=revision+1
    WHERE NEW.target_type='builder' AND builder_id=NEW.target_id AND profile_consented_at IS NOT NULL;
  UPDATE builders SET published_at=NULL, updated_at=unixepoch()
    WHERE NEW.target_type='builder' AND id=NEW.target_id;
  DELETE FROM project_builders WHERE NEW.target_type='credit' AND credit_id=NEW.target_id;
  UPDATE publication_changes SET status='rejected', reviewed=unixepoch(), reviewer=NEW.reviewed_by
    WHERE kind=NEW.target_type AND target=NEW.target_id AND status='pending';
END;
