CREATE TABLE `raid_occurrence_issued` (
	`raid_team_id` text NOT NULL,
	`local_date` text NOT NULL,
	`snapshot_hash` text NOT NULL,
	`snapshot_json` text NOT NULL,
	`issued_at` integer NOT NULL,
	PRIMARY KEY(`raid_team_id`, `local_date`, `snapshot_hash`)
);
