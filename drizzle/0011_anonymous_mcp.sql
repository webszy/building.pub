-- D1 keeps foreign keys enabled. Preserve the only inbound references during the rebuild.
CREATE TABLE __agent_links AS SELECT id, builder_receipt_id FROM submissions WHERE builder_receipt_id IS NOT NULL;--> statement-breakpoint
UPDATE submissions SET builder_receipt_id = NULL WHERE builder_receipt_id IS NOT NULL;--> statement-breakpoint
CREATE TABLE `__new_agent_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text,
	`token_id` text,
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
	`builder_result_id` text,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`token_id`) REFERENCES `agent_tokens`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "agent_origin" CHECK(("__new_agent_jobs"."owner" is null and "__new_agent_jobs"."token_id" is null and "__new_agent_jobs"."operation" in ('project','builder')) or ("__new_agent_jobs"."owner" is not null and "__new_agent_jobs"."token_id" is not null)),
	CONSTRAINT "agent_state" CHECK("__new_agent_jobs"."state" in ('unsent','queued','succeeded','failed'))
);
--> statement-breakpoint
INSERT INTO `__new_agent_jobs`("id", "owner", "token_id", "operation", "idem_key", "payload", "entity", "credit", "batch_id", "state", "error", "created", "sent", "commit_id", "builder_result_id") SELECT "id", "owner", "token_id", "operation", "idem_key", "payload", "entity", "credit", "batch_id", "state", "error", "created", "sent", "commit_id", NULL FROM `agent_jobs`;--> statement-breakpoint
DROP TABLE `agent_jobs`;--> statement-breakpoint
ALTER TABLE `__new_agent_jobs` RENAME TO `agent_jobs`;--> statement-breakpoint
UPDATE submissions SET builder_receipt_id = (SELECT builder_receipt_id FROM __agent_links WHERE id = submissions.id)
WHERE id IN (SELECT id FROM __agent_links);--> statement-breakpoint
DROP TABLE __agent_links;--> statement-breakpoint
CREATE UNIQUE INDEX `agent_jobs_entity_unique` ON `agent_jobs` (`entity`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_jobs_credit_unique` ON `agent_jobs` (`credit`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_jobs_builder_result_id_unique` ON `agent_jobs` (`builder_result_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_idempotency` ON `agent_jobs` (`owner`,`operation`,`idem_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `agent_anonymous_idempotency` ON `agent_jobs` (`operation`,`idem_key`) WHERE "agent_jobs"."owner" is null;--> statement-breakpoint
CREATE INDEX `agent_jobs_quota` ON `agent_jobs` (`owner`,`operation`,`created`);--> statement-breakpoint
CREATE INDEX `agent_jobs_batch` ON `agent_jobs` (`owner`,`batch_id`);--> statement-breakpoint
CREATE INDEX `agent_jobs_state` ON `agent_jobs` (`state`);
