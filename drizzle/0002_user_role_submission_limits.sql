ALTER TABLE `users` ADD COLUMN `role` text NOT NULL DEFAULT 'user' CHECK(`role` in ('user', 'admin'));
--> statement-breakpoint
CREATE TABLE `submission_rate_limits` (
	`bucket_key` text PRIMARY KEY NOT NULL,
	`window_started_at` integer NOT NULL,
	`attempt_count` integer NOT NULL,
	CONSTRAINT "submission_rate_limits_count_check" CHECK("submission_rate_limits"."attempt_count" >= 0)
);
