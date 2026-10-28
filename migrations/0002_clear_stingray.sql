ALTER TABLE `persons` ADD `deleted_at` integer;--> statement-breakpoint
ALTER TABLE `persons` ADD `deleted_by` text REFERENCES users(id);--> statement-breakpoint
CREATE INDEX `persons_deleted_at_idx` ON `persons` (`deleted_at`);