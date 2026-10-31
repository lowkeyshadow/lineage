ALTER TABLE `lineages` ADD `tier` text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE `lineages` ADD `max_persons` integer DEFAULT 500 NOT NULL;--> statement-breakpoint
ALTER TABLE `lineages` ADD `max_collaborators` integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `plan` text DEFAULT 'free' NOT NULL;--> statement-breakpoint
ALTER TABLE `users` ADD `plan_expires_at` integer;