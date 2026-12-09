CREATE TABLE `raid_guild_bindings` (
	`raid_team_id` text PRIMARY KEY NOT NULL,
	`guild_name` text NOT NULL,
	`actor_id` text NOT NULL,
	`actor_username` text NOT NULL,
	`reason` text NOT NULL,
	`timestamp` integer NOT NULL
);
