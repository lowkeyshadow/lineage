CREATE TABLE `user_lineage_views` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`lineage_id` text NOT NULL,
	`viewed_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`lineage_id`) REFERENCES `lineages`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_lineage_views_user_lineage_idx` ON `user_lineage_views` (`user_id`,`lineage_id`);--> statement-breakpoint
CREATE INDEX `user_lineage_views_user_id_idx` ON `user_lineage_views` (`user_id`);--> statement-breakpoint