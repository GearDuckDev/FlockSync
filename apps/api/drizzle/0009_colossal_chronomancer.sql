CREATE TABLE `loot_hard_reserve_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_username` text NOT NULL,
	`action` text NOT NULL,
	`reason` text NOT NULL,
	`reserve_json` text NOT NULL,
	`timestamp` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `loot_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `loot_hard_reserve_audit_session_idx` ON `loot_hard_reserve_audit` (`session_id`);--> statement-breakpoint
CREATE TABLE `loot_hard_reserves` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`item_id` integer NOT NULL,
	`recipient_json` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `loot_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `loot_hard_reserves_session_item_idx` ON `loot_hard_reserves` (`session_id`,`item_id`);