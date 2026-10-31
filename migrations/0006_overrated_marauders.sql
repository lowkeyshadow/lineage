ALTER TABLE `lineages` ADD `storage_used_bytes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `lineages` ADD `storage_limit_bytes` integer DEFAULT 104857600 NOT NULL;