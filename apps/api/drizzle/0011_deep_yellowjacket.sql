CREATE TABLE `loot_lock_history` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`revision` integer NOT NULL,
	`action` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_username` text NOT NULL,
	`reason` text NOT NULL,
	`snapshot_json` text,
	`timestamp` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `loot_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `loot_lock_history_revision_idx` ON `loot_lock_history` (`session_id`,`revision`);--> statement-breakpoint
CREATE TABLE `loot_lock_states` (
	`session_id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`revision` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `loot_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
