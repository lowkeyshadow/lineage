ALTER TABLE `lineages` ADD `primary_language` text DEFAULT 'Primary' NOT NULL;--> statement-breakpoint
ALTER TABLE `lineages` ADD `secondary_language` text;--> statement-breakpoint
ALTER TABLE `persons` ADD `name_alt` text;--> statement-breakpoint
ALTER TABLE `persons` ADD `maiden_name_alt` text;