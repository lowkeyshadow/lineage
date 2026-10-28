ALTER TABLE `lineage_admins` ADD `can_approve` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `lineage_admins` ADD `can_edit` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `lineage_admins` ADD `can_delete` integer DEFAULT false NOT NULL;