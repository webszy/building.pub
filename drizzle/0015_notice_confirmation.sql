CREATE TABLE `notice_confirmations` (
	`id` text PRIMARY KEY NOT NULL,
	`notice_id` text NOT NULL,
	`address_hash` text NOT NULL,
	`email` text,
	`official` integer NOT NULL,
	`confirm_hash` text,
	`decline_hash` text,
	`expires` integer NOT NULL,
	FOREIGN KEY (`notice_id`) REFERENCES `submission_notifications`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notice_recipient` ON `notice_confirmations` (`notice_id`,`address_hash`);--> statement-breakpoint
CREATE INDEX `notice_expiry` ON `notice_confirmations` (`expires`);--> statement-breakpoint
ALTER TABLE `submission_notifications` ADD `verified_id` text;
--> statement-breakpoint
-- Earlier contact fields do not establish mailbox consent. Preserve audit
-- history and target reservations. Never deliver a legacy queued message.
UPDATE submission_notifications
SET email = NULL, project_contact_email = NULL, contact_source_url = NULL,
    state = CASE WHEN state='queued' THEN 'closed' WHEN state='sending' THEN 'failed' ELSE state END,
    error = CASE WHEN state='sending' THEN 'DELIVERY_UNCERTAIN' ELSE error END
WHERE state IN ('queued','sending');
--> statement-breakpoint
-- First verified recipient wins. Keep only the winning withdrawal digest,
-- limited to the remaining lifetime of this individual notification.
CREATE TRIGGER notice_confirmed AFTER UPDATE OF verified_id ON submission_notifications
WHEN NEW.verified_id IS NOT NULL AND OLD.verified_id IS NULL
BEGIN
  DELETE FROM notice_confirmations WHERE notice_id=NEW.id AND id<>NEW.verified_id;
  UPDATE notice_confirmations SET email=NULL, confirm_hash=NULL, expires=NEW.updated_at+2592000
    WHERE id=NEW.verified_id AND notice_id=NEW.id;
END;
--> statement-breakpoint
-- Revocation and permission to hand a message to the sender are serialized.
CREATE TRIGGER notice_revoked AFTER UPDATE OF decline_hash ON notice_confirmations
WHEN OLD.decline_hash IS NOT NULL AND NEW.decline_hash IS NULL
BEGIN
  -- Respect refusals across duplicate jobs, including invitations still in
  -- flight. Never cancel a different already-confirmed notification.
  INSERT INTO submission_rate_limits(bucket_key, window_started_at, attempt_count)
    VALUES('notice-declined:' || NEW.address_hash, unixepoch(), 1)
    ON CONFLICT(bucket_key) DO UPDATE SET window_started_at=unixepoch();
  DELETE FROM notice_confirmations WHERE address_hash=NEW.address_hash AND email IS NOT NULL;
  UPDATE submission_notifications SET state='closed', email=NULL, project_contact_email=NULL,
    contact_source_url=NULL, updated_at=unixepoch()
    WHERE id=NEW.notice_id AND state IN ('waiting','queued') AND
      (verified_id=NEW.id OR (verified_id IS NULL AND target IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM notice_confirmations WHERE notice_id=NEW.notice_id AND email IS NOT NULL)));
END;
--> statement-breakpoint
-- Also covers failures handled by the intake consumer and maintenance task.
CREATE TRIGGER notice_finished AFTER UPDATE OF state ON submission_notifications
WHEN NEW.state NOT IN ('waiting','queued')
BEGIN
  DELETE FROM notice_confirmations WHERE notice_id=NEW.id;
END;
--> statement-breakpoint
-- Withdrawal is final for the pending notification, even if the listing
-- becomes public again before either the user or the queue acts.
CREATE TRIGGER notice_project_withdrawn AFTER UPDATE OF published_at ON projects
WHEN NEW.published_at IS NULL AND OLD.published_at IS NOT NULL
BEGIN
  UPDATE submission_notifications SET state='closed', email=NULL, project_contact_email=NULL,
    contact_source_url=NULL, updated_at=unixepoch() WHERE state IN ('waiting','queued') AND (
    id IN (SELECT id FROM submissions WHERE project_id=NEW.id AND status='approved')
    OR id IN (SELECT id FROM builder_submissions WHERE project_id=NEW.id AND status='approved')
    OR target IN (SELECT 'builder:' || link.builder_id FROM project_builders link
      WHERE link.project_id=NEW.id AND link.verified_at IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM project_builders pb JOIN projects p ON p.id=pb.project_id
        WHERE pb.builder_id=link.builder_id AND pb.verified_at IS NOT NULL AND p.published_at<=unixepoch()
      )));
END;
--> statement-breakpoint
CREATE TRIGGER notice_builder_withdrawn AFTER UPDATE OF published_at ON builders
WHEN NEW.published_at IS NULL AND OLD.published_at IS NOT NULL
BEGIN
  UPDATE submission_notifications SET state='closed', email=NULL, project_contact_email=NULL,
    contact_source_url=NULL, updated_at=unixepoch() WHERE state IN ('waiting','queued') AND (
    id IN (SELECT id FROM builder_submissions WHERE builder_id=NEW.id AND status='approved')
    OR id IN (SELECT s.id FROM submissions s JOIN agent_jobs j ON s.id=j.id
      WHERE s.suggested_builder_id=NEW.id AND s.status='approved' AND CASE WHEN json_valid(j.payload) THEN json_extract(j.payload,'$.projectId') END IS NOT NULL)
  );
END;
--> statement-breakpoint
-- Unlink ends a specific attribution request, and a general profile notice
-- only if its last public work disappears. The project remains independent.
CREATE TRIGGER notice_credit_removed AFTER DELETE ON project_builders
WHEN OLD.verified_at IS NOT NULL
BEGIN
  UPDATE submission_notifications SET state='closed', email=NULL, project_contact_email=NULL,
    contact_source_url=NULL, updated_at=unixepoch() WHERE state IN ('waiting','queued') AND (
    id IN (SELECT id FROM builder_submissions WHERE project_id=OLD.project_id AND builder_id=OLD.builder_id AND status='approved')
    OR id IN (SELECT s.id FROM submissions s JOIN agent_jobs j ON s.id=j.id
      WHERE s.project_id=OLD.project_id AND s.suggested_builder_id=OLD.builder_id AND s.status='approved'
        AND CASE WHEN json_valid(j.payload) THEN json_extract(j.payload,'$.projectId') END IS NOT NULL)
    OR (target='builder:' || OLD.builder_id AND NOT EXISTS (
      SELECT 1 FROM project_builders pb JOIN projects p ON p.id=pb.project_id
      WHERE pb.builder_id=OLD.builder_id AND pb.verified_at IS NOT NULL AND p.published_at<=unixepoch()
    )));
END;
