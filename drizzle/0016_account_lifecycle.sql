CREATE TABLE `account_cleanup` (
	`subject` text PRIMARY KEY NOT NULL,
	`deleted` integer NOT NULL,
	`received` integer NOT NULL,
	`completed` integer,
	`attempts` integer DEFAULT 0 NOT NULL,
	`attempted` integer
);
--> statement-breakpoint
CREATE INDEX `cleanup_due` ON `account_cleanup` (`completed`,`attempted`);--> statement-breakpoint
CREATE TABLE `builder_privacy_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`builder_id` text NOT NULL,
	`created` integer NOT NULL,
	`reviewed` integer,
	`reviewer` text,
	FOREIGN KEY (`builder_id`) REFERENCES `builders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `builder_privacy_open` ON `builder_privacy_reviews` (`builder_id`) WHERE "builder_privacy_reviews"."reviewed" is null;--> statement-breakpoint
CREATE TABLE `__new_web_receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`batch_id` text NOT NULL,
	`position` integer NOT NULL,
	`fingerprint` text NOT NULL,
	`owner` text,
	`code_hash` text,
	`created_at` integer NOT NULL,
	`relationship` text NOT NULL,
	`contact` text,
	`open_source` integer,
	`detached` integer DEFAULT false NOT NULL,
	`decided_at` integer,
	`target_type` text,
	`target_id` text,
	`reason` text,
	`source_url` text,
	`decision` text,
	`reviewed_by` text,
	`feedback` text,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "web_authority" CHECK(("__new_web_receipts"."detached"=0 and (("__new_web_receipts"."owner" is null) <> ("__new_web_receipts"."code_hash" is null)))
    or ("__new_web_receipts"."detached"=1 and "__new_web_receipts"."kind"='removal' and "__new_web_receipts"."owner" is null and "__new_web_receipts"."code_hash" is null
      and "__new_web_receipts"."contact" is null and "__new_web_receipts"."decision" is not null and "__new_web_receipts"."target_type" is not null and "__new_web_receipts"."target_id" is not null))
);
--> statement-breakpoint
INSERT INTO `__new_web_receipts`("id", "kind", "batch_id", "position", "fingerprint", "owner", "code_hash", "created_at", "relationship", "contact", "open_source", "target_type", "target_id", "reason", "source_url", "decision", "reviewed_by", "feedback") SELECT "id", "kind", "batch_id", "position", "fingerprint", "owner", "code_hash", "created_at", "relationship", "contact", "open_source", "target_type", "target_id", "reason", "source_url", "decision", "reviewed_by", "feedback" FROM `web_receipts`;--> statement-breakpoint
DROP TABLE `web_receipts`;--> statement-breakpoint
ALTER TABLE `__new_web_receipts` RENAME TO `web_receipts`;--> statement-breakpoint
CREATE UNIQUE INDEX `web_batch_position` ON `web_receipts` (`batch_id`,`position`);--> statement-breakpoint
CREATE INDEX `web_owner_created` ON `web_receipts` (`owner`,`created_at`);--> statement-breakpoint
ALTER TABLE `builder_submissions` ADD `institutional` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `submissions` ADD `institutional` integer DEFAULT false NOT NULL;
--> statement-breakpoint
-- Legacy admin intake had no Web receipt. Never classify a Web or agent row by role.
UPDATE submissions SET institutional=1
WHERE submitted_by IN (SELECT id FROM users WHERE role='admin')
  AND NOT EXISTS (SELECT 1 FROM web_receipts w WHERE w.id=submissions.id)
  AND NOT EXISTS (SELECT 1 FROM agent_jobs j WHERE j.id=submissions.id OR j.builder_result_id=submissions.id);

--> statement-breakpoint
-- Legacy admin intake had no Web receipt. Never classify a Web or agent row by role.
UPDATE builder_submissions SET institutional=1
WHERE submitted_by IN (SELECT id FROM users WHERE role='admin')
  AND NOT EXISTS (SELECT 1 FROM web_receipts w WHERE w.id=builder_submissions.id)
  AND NOT EXISTS (SELECT 1 FROM agent_jobs j WHERE j.id=builder_submissions.id OR j.builder_result_id=builder_submissions.id);
