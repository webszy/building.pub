CREATE TABLE `ads_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`occurred` text NOT NULL,
	`state` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ads_delivery_expiry` ON `ads_deliveries` (`expires`);--> statement-breakpoint
CREATE TABLE `ads_order_links` (
	`order_id` text PRIMARY KEY NOT NULL,
	`token` text NOT NULL,
	`click_id` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `ads_links_token` ON `ads_order_links` (`token`);--> statement-breakpoint
CREATE INDEX `ads_links_expiry` ON `ads_order_links` (`expires`);