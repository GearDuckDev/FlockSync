CREATE TABLE `loot_awards` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`snapshot_revision` integer NOT NULL,
	`reservation_id` text NOT NULL,
	`reservation_revision` integer NOT NULL,
	`kind` text NOT NULL,
	`item_id` integer NOT NULL,
	`recipient_guid` text NOT NULL,
	`recipient_name` text NOT NULL,
	`controller_guid` text NOT NULL,
	`timestamp` integer NOT NULL,
	`guild_name` text NOT NULL,
	`uploaded_by` text NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `loot_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `loot_awards_reservation_idx` ON `loot_awards` (`session_id`,`reservation_id`,`reservation_revision`);--> statement-breakpoint
CREATE INDEX `loot_awards_guild_idx` ON `loot_awards` (`guild_name`,`session_id`);