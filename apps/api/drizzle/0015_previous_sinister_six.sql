CREATE TABLE `__raid_history_audit_backup` AS SELECT * FROM `raid_history_audit`;--> statement-breakpoint
DROP TABLE `raid_history_audit`;--> statement-breakpoint
CREATE TABLE `__new_raid_history` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text DEFAULT 'SCHEDULED' NOT NULL,
	`raid_team_id` text,
	`scheduled_at` integer,
	`started_at` integer,
	`local_date` text,
	`schedule_json` text,
	`instance_name` text,
	`contents_json` text NOT NULL,
	`revision` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_raid_history`("id", "kind", "raid_team_id", "scheduled_at", "started_at", "local_date", "schedule_json", "instance_name", "contents_json", "revision", "created_at", "updated_at", "deleted")
SELECT "id", 'SCHEDULED', "raid_team_id", "scheduled_at", NULL, "local_date", "schedule_json", NULL, "contents_json", "revision", "created_at", "updated_at", "deleted" FROM `raid_history`;--> statement-breakpoint
DROP TABLE `raid_history`;--> statement-breakpoint
ALTER TABLE `__new_raid_history` RENAME TO `raid_history`;--> statement-breakpoint
CREATE UNIQUE INDEX `raid_history_occurrence_idx` ON `raid_history` (`raid_team_id`,`local_date`);--> statement-breakpoint
CREATE INDEX `raid_history_time_idx` ON `raid_history` (`scheduled_at`);--> statement-breakpoint
CREATE TABLE `raid_history_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`run_id` text NOT NULL,
	`revision` integer NOT NULL,
	`actor_id` text NOT NULL,
	`actor_username` text NOT NULL,
	`action` text NOT NULL,
	`reason` text NOT NULL,
	`before_json` text,
	`after_json` text NOT NULL,
	`timestamp` integer NOT NULL,
	FOREIGN KEY (`run_id`) REFERENCES `raid_history`(`id`) ON UPDATE no action ON DELETE no action
);--> statement-breakpoint
INSERT INTO `raid_history_audit` SELECT * FROM `__raid_history_audit_backup`;--> statement-breakpoint
DROP TABLE `__raid_history_audit_backup`;--> statement-breakpoint
CREATE UNIQUE INDEX `raid_history_audit_revision_idx` ON `raid_history_audit` (`run_id`,`revision`);