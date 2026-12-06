CREATE TABLE `loot_raid_plans` (
	`session_id` text PRIMARY KEY NOT NULL,
	`raid_team_id` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `loot_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `loot_soft_reserve_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_username` text NOT NULL,
	`action` text NOT NULL,
	`pick_json` text NOT NULL,
	`timestamp` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `loot_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `loot_soft_reserve_audit_session_idx` ON `loot_soft_reserve_audit` (`session_id`);--> statement-breakpoint
CREATE TABLE `loot_soft_reserves` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`character_guid` text NOT NULL,
	`tier_name` text NOT NULL,
	`item_id` integer NOT NULL,
	`created_by` text NOT NULL,
	`created_by_username` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `loot_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `loot_soft_reserves_character_item_idx` ON `loot_soft_reserves` (`session_id`,`character_guid`,`item_id`);