CREATE TABLE `builders` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`avatar_url` text,
	`created_at` integer NOT NULL,
	CONSTRAINT "builders_slug_check" CHECK(length("builders"."slug") between 1 and 80
  and "builders"."slug" not glob '*[^a-z0-9-]*'
  and "builders"."slug" not like '-%'
  and "builders"."slug" not like '%-'
  and "builders"."slug" not like '%--%'),
	CONSTRAINT "builders_name_check" CHECK(length("builders"."name") between 1 and 80),
	CONSTRAINT "builders_avatar_url_check" CHECK("builders"."avatar_url" is null or length("builders"."avatar_url") between 1 and 2000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `builders_slug_unique` ON `builders` (`slug`);--> statement-breakpoint
CREATE TABLE `project_builders` (
	`project_id` text NOT NULL,
	`builder_id` text NOT NULL,
	PRIMARY KEY(`project_id`, `builder_id`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE cascade ON DELETE restrict,
	FOREIGN KEY (`builder_id`) REFERENCES `builders`(`id`) ON UPDATE cascade ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `project_builders_builder_id_idx` ON `project_builders` (`builder_id`);--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`name` text NOT NULL,
	`website_url` text NOT NULL,
	`normalized_url` text NOT NULL,
	`tagline` text,
	`description` text,
	`logo_url` text,
	`preview_image_url` text,
	`category` text NOT NULL,
	`kind` text,
	`stage` text NOT NULL,
	`is_open_source` integer DEFAULT false NOT NULL,
	`published_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "projects_slug_check" CHECK(length("projects"."slug") between 1 and 80
  and "projects"."slug" not glob '*[^a-z0-9-]*'
  and "projects"."slug" not like '-%'
  and "projects"."slug" not like '%-'
  and "projects"."slug" not like '%--%'),
	CONSTRAINT "projects_name_check" CHECK(length("projects"."name") between 1 and 80),
	CONSTRAINT "projects_tagline_check" CHECK("projects"."tagline" is null or length("projects"."tagline") between 1 and 140),
	CONSTRAINT "projects_description_check" CHECK("projects"."description" is null or length("projects"."description") between 1 and 2000),
	CONSTRAINT "projects_website_url_check" CHECK(length("projects"."website_url") between 1 and 2000),
	CONSTRAINT "projects_normalized_url_check" CHECK(length("projects"."normalized_url") between 1 and 2000),
	CONSTRAINT "projects_logo_url_check" CHECK("projects"."logo_url" is null or length("projects"."logo_url") between 1 and 2000),
	CONSTRAINT "projects_preview_image_url_check" CHECK("projects"."preview_image_url" is null or length("projects"."preview_image_url") between 1 and 2000),
	CONSTRAINT "projects_category_check" CHECK("projects"."category" in ('Developer Tools', 'AI & Agents', 'Web Apps', 'Mobile Apps', 'Design')),
	CONSTRAINT "projects_kind_check" CHECK("projects"."kind" is null or "projects"."kind" in ('SaaS', 'Web App', 'CLI', 'Extension', 'Desktop')),
	CONSTRAINT "projects_stage_check" CHECK("projects"."stage" in ('Building', 'Launched', 'Experiment'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `projects_slug_unique` ON `projects` (`slug`);--> statement-breakpoint
CREATE UNIQUE INDEX `projects_normalized_url_unique` ON `projects` (`normalized_url`);--> statement-breakpoint
CREATE INDEX `projects_published_at_idx` ON `projects` (`published_at`);--> statement-breakpoint
CREATE INDEX `projects_category_idx` ON `projects` (`category`);--> statement-breakpoint
CREATE INDEX `projects_stage_idx` ON `projects` (`stage`);--> statement-breakpoint
CREATE TABLE `submissions` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`normalized_url` text NOT NULL,
	`status` text NOT NULL,
	`project_id` text,
	`reviewed_by` text,
	`review_note` text,
	`submitted_at` integer NOT NULL,
	`reviewed_at` integer,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE cascade ON DELETE restrict,
	CONSTRAINT "submissions_url_check" CHECK(length("submissions"."url") between 1 and 2000),
	CONSTRAINT "submissions_normalized_url_check" CHECK(length("submissions"."normalized_url") between 1 and 2000),
	CONSTRAINT "submissions_status_check" CHECK("submissions"."status" in ('pending', 'approved', 'rejected')),
	CONSTRAINT "submissions_reviewed_by_check" CHECK("submissions"."reviewed_by" is null or length("submissions"."reviewed_by") between 1 and 200),
	CONSTRAINT "submissions_review_note_check" CHECK("submissions"."review_note" is null or length("submissions"."review_note") between 1 and 2000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `submissions_pending_normalized_url_unique` ON `submissions` (`normalized_url`) WHERE "submissions"."status" = 'pending';--> statement-breakpoint
CREATE INDEX `submissions_normalized_url_idx` ON `submissions` (`normalized_url`);--> statement-breakpoint
CREATE INDEX `submissions_status_idx` ON `submissions` (`status`);--> statement-breakpoint
CREATE INDEX `submissions_project_id_idx` ON `submissions` (`project_id`);