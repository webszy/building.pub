CREATE TABLE `submission_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`job_id` text NOT NULL,
	`email` text,
	`project_contact_email` text,
	`contact_source_url` text,
	`confirmed_by` text,
	`target` text,
	`state` text DEFAULT 'waiting' NOT NULL,
	`error` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`job_id`) REFERENCES `agent_jobs`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "notice_state" CHECK("submission_notifications"."state" in ('waiting','queued','sending','sent','closed','disabled','failed')),
	CONSTRAINT "notice_source" CHECK(("submission_notifications"."project_contact_email" is null) = ("submission_notifications"."contact_source_url" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `submission_notifications_target_unique` ON `submission_notifications` (`target`);--> statement-breakpoint
CREATE INDEX `notice_job` ON `submission_notifications` (`job_id`);