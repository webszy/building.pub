CREATE TABLE `web_receipts` (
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
	`target_type` text,
	`target_id` text,
	`reason` text,
	`source_url` text,
	`decision` text,
	`reviewed_by` text,
	`feedback` text,
	FOREIGN KEY (`owner`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "web_authority" CHECK(("web_receipts"."owner" is null) <> ("web_receipts"."code_hash" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `web_batch_position` ON `web_receipts` (`batch_id`,`position`);--> statement-breakpoint
CREATE INDEX `web_owner_created` ON `web_receipts` (`owner`,`created_at`);--> statement-breakpoint
ALTER TABLE `builder_submissions` ADD `follow_up` text;--> statement-breakpoint
ALTER TABLE `submissions` ADD `follow_up` text;