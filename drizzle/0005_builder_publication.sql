ALTER TABLE `builders` ADD `type` text CONSTRAINT "builders_type_check" CHECK("type" is null or "type" in ('Person', 'Team', 'Company', 'Organization'));--> statement-breakpoint
ALTER TABLE `builders` ADD `headline` text;--> statement-breakpoint
ALTER TABLE `builders` ADD `bio` text;--> statement-breakpoint
ALTER TABLE `builders` ADD `website_url` text;--> statement-breakpoint
ALTER TABLE `builders` ADD `github_url` text;--> statement-breakpoint
ALTER TABLE `builders` ADD `x_url` text;--> statement-breakpoint
ALTER TABLE `builders` ADD `linkedin_url` text;--> statement-breakpoint
ALTER TABLE `builders` ADD `updated_at` integer;--> statement-breakpoint
ALTER TABLE `builders` ADD `published_at` integer;--> statement-breakpoint
CREATE INDEX `builders_published_at_idx` ON `builders` (`published_at`);--> statement-breakpoint
ALTER TABLE `project_builders` ADD `verified_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `project_builders_verified_project_unique` ON `project_builders` (`project_id`) WHERE "project_builders"."verified_at" is not null;
