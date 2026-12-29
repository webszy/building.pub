CREATE TABLE `builder_submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`profile` text NOT NULL,
	`source_url` text NOT NULL,
	`evidence` text,
	`project_id` text,
	`project_submission_id` text,
	`builder_id` text,
	`status` text NOT NULL,
	`submitted_by` text,
	`submitted_at` integer NOT NULL,
	`reviewed_by` text,
	`reviewed_at` integer,
	`review_note` text,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_submission_id`) REFERENCES `submissions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`builder_id`) REFERENCES `builders`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "builder_submission_slug_check" CHECK(length("builder_submissions"."slug") between 1 and 80
  and "builder_submissions"."slug" not glob '*[^a-z0-9-]*'
  and "builder_submissions"."slug" not like '-%'
  and "builder_submissions"."slug" not like '%-'
  and "builder_submissions"."slug" not like '%--%'),
	CONSTRAINT "builder_submission_target" CHECK("builder_submissions"."project_id" is null or "builder_submissions"."project_submission_id" is null),
	CONSTRAINT "builder_submission_status" CHECK("builder_submissions"."status" in ('pending', 'approved', 'rejected') and ("builder_submissions"."status" = 'approved') = ("builder_submissions"."builder_id" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `builder_pending_slug_unique` ON `builder_submissions` (`slug`) WHERE "builder_submissions"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX `builder_project_submission_unique` ON `builder_submissions` (`project_submission_id`);--> statement-breakpoint
CREATE INDEX `builder_submission_status_idx` ON `builder_submissions` (`status`,`submitted_at`);--> statement-breakpoint
ALTER TABLE `project_builders` ADD `verified_by` text;--> statement-breakpoint
ALTER TABLE `project_builders` ADD `evidence` text;--> statement-breakpoint
ALTER TABLE `submissions` ADD `kind` text;--> statement-breakpoint
ALTER TABLE `submissions` ADD `suggested_builder_id` text REFERENCES builders(id);--> statement-breakpoint
ALTER TABLE `submissions` ADD `evidence` text;--> statement-breakpoint
ALTER TABLE `submissions` ADD `submitted_by` text;