CREATE TABLE `user_timezones` (
	`user_id` text PRIMARY KEY NOT NULL,
	`timezone` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
