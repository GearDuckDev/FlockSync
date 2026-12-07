CREATE TABLE `raid_history` (
	`id` text PRIMARY KEY NOT NULL,
	`raid_team_id` text NOT NULL,
	`scheduled_at` integer NOT NULL,
	`local_date` text NOT NULL,
	`schedule_json` text NOT NULL,
	`contents_json` text NOT NULL,
	`revision` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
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
);
--> statement-breakpoint
CREATE UNIQUE INDEX `raid_history_audit_revision_idx` ON `raid_history_audit` (`run_id`,`revision`);