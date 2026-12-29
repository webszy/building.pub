CREATE TABLE `agent_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`token_id` text NOT NULL,
	`operation` text NOT NULL,
	`idem_key` text NOT NULL,
	`payload` text NOT NULL,
	`entity` text,
	`credit` text,
	`batch_id` text,
	`state` text NOT NULL,
	`error` text,
	`created` integer NOT NULL,
	`sent` integer,
	`commit_id` text,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`token_id`) REFERENCES `agent_tokens`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "agent_state" CHECK("agent_jobs"."state" in ('unsent','queued','succeeded','failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_jobs_entity_unique` ON `agent_jobs` (`entity`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_jobs_credit_unique` ON `agent_jobs` (`credit`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_idempotency` ON `agent_jobs` (`owner`,`operation`,`idem_key`);--> statement-breakpoint
CREATE INDEX `agent_jobs_quota` ON `agent_jobs` (`owner`,`operation`,`created`);--> statement-breakpoint
CREATE INDEX `agent_jobs_batch` ON `agent_jobs` (`owner`,`batch_id`);--> statement-breakpoint
CREATE INDEX `agent_jobs_state` ON `agent_jobs` (`state`);--> statement-breakpoint
CREATE TABLE `agent_tokens` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`digest` text NOT NULL,
	`scopes` text NOT NULL,
	`created` integer NOT NULL,
	`expires` integer NOT NULL,
	`revoked` integer,
	`last_used` integer,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `agent_tokens_digest_unique` ON `agent_tokens` (`digest`);--> statement-breakpoint
CREATE INDEX `agent_tokens_owner` ON `agent_tokens` (`owner`);--> statement-breakpoint
ALTER TABLE `builder_submissions` ADD `revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `submissions` ADD `source_url` text;--> statement-breakpoint
ALTER TABLE `submissions` ADD `builder_receipt_id` text REFERENCES agent_jobs(id);--> statement-breakpoint
ALTER TABLE `submissions` ADD `revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `agent_disabled_at` integer;