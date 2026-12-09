CREATE TABLE `raid_legacy_tombstones` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`record_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_username` text NOT NULL,
	`reason` text NOT NULL,
	`record_json` text NOT NULL,
	`timestamp` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `raid_legacy_tombstone_record_idx` ON `raid_legacy_tombstones` (`kind`,`record_id`);