CREATE TABLE `meeting_confirmation` (
	`meetingId` text PRIMARY KEY NOT NULL,
	`organizerId` text NOT NULL,
	`connectionId` text NOT NULL,
	`eventId` text NOT NULL,
	`startsAt` integer NOT NULL,
	`durationMinutes` integer NOT NULL,
	`timeZone` text NOT NULL,
	`lease` text NOT NULL,
	`leaseUntil` integer NOT NULL,
	FOREIGN KEY (`meetingId`) REFERENCES `meeting`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `session` ADD `adminMfaVerified` integer DEFAULT false NOT NULL;