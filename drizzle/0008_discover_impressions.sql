CREATE TABLE `discover_impressions` (
	`session_hash` text NOT NULL,
	`project_id` text NOT NULL,
	`seen_at` integer DEFAULT (unixepoch()) NOT NULL,
	PRIMARY KEY(`session_hash`, `project_id`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE cascade ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `discover_recent_idx` ON `discover_impressions` (`seen_at`,`project_id`);--> statement-breakpoint
CREATE INDEX `discover_project_idx` ON `discover_impressions` (`project_id`);