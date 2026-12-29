CREATE TABLE `claim_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`project_id` text,
	`builder_id` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`evidence` text,
	`source_url` text,
	`feedback` text,
	`note` text,
	`reviewer` text,
	`reviewed` integer,
	`created` integer DEFAULT (unixepoch()) NOT NULL,
	`revoked_by` text,
	`revoked` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`builder_id`) REFERENCES `builders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`reviewer`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`revoked_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "claim_one_target" CHECK(("claim_requests"."project_id" is null) <> ("claim_requests"."builder_id" is null)),
	CONSTRAINT "claim_state" CHECK("claim_requests"."status" in ('pending','needs_info','approved','rejected','revoked'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `claim_project_owner` ON `claim_requests` (`project_id`) WHERE "claim_requests"."status" = 'approved';--> statement-breakpoint
CREATE UNIQUE INDEX `claim_builder_owner` ON `claim_requests` (`builder_id`) WHERE "claim_requests"."status" = 'approved';--> statement-breakpoint
CREATE UNIQUE INDEX `claim_one_builder` ON `claim_requests` (`user_id`) WHERE "claim_requests"."status" = 'approved' and "claim_requests"."builder_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `claim_open_project` ON `claim_requests` (`user_id`,`project_id`) WHERE "claim_requests"."status" in ('pending','needs_info');--> statement-breakpoint
CREATE UNIQUE INDEX `claim_open_builder` ON `claim_requests` (`user_id`,`builder_id`) WHERE "claim_requests"."status" in ('pending','needs_info');--> statement-breakpoint
CREATE INDEX `claim_history` ON `claim_requests` (`user_id`,`created`);--> statement-breakpoint
ALTER TABLE `publication_changes` ADD `claim_id` text REFERENCES claim_requests(id);--> statement-breakpoint
ALTER TABLE `users` ADD `disabled_at` integer;