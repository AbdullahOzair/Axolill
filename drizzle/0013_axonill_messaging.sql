CREATE TABLE `chat_attachment` (
	`messageId` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`bytes` integer NOT NULL,
	FOREIGN KEY (`messageId`) REFERENCES `chat_message`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_attachment_key_unique` ON `chat_attachment` (`key`);--> statement-breakpoint
CREATE TABLE `chat_message` (
	`sequence` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`id` text NOT NULL,
	`conversationId` text NOT NULL,
	`senderId` text,
	`senderRole` text NOT NULL,
	`content` text NOT NULL,
	`replyId` text,
	`projectId` text,
	`createdAt` integer DEFAULT (unixepoch()) NOT NULL,
	`editedAt` integer,
	`deletedAt` integer,
	`notifiedAt` integer,
	FOREIGN KEY (`conversationId`) REFERENCES `message_conversation`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`senderId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`replyId`) REFERENCES `chat_message`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`projectId`) REFERENCES `project`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_message_id_unique` ON `chat_message` (`id`);--> statement-breakpoint
CREATE INDEX `chat_message_conversation_idx` ON `chat_message` (`conversationId`,`sequence`);--> statement-breakpoint
CREATE INDEX `chat_message_outbox_idx` ON `chat_message` (`notifiedAt`,`sequence`);--> statement-breakpoint
CREATE TABLE `chat_participant` (
	`conversationId` text NOT NULL,
	`userId` text NOT NULL,
	`delivered` integer DEFAULT 0 NOT NULL,
	`read` integer DEFAULT 0 NOT NULL,
	`pinned` integer DEFAULT 0 NOT NULL,
	`muted` integer DEFAULT 0 NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`conversationId`, `userId`),
	FOREIGN KEY (`conversationId`) REFERENCES `message_conversation`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `chat_participant_user_idx` ON `chat_participant` (`userId`);--> statement-breakpoint
CREATE TABLE `chat_reaction` (
	`messageId` text NOT NULL,
	`userId` text NOT NULL,
	`emoji` text NOT NULL,
	PRIMARY KEY(`messageId`, `userId`),
	FOREIGN KEY (`messageId`) REFERENCES `chat_message`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `chat_reaction_user_message_idx` ON `chat_reaction` (`userId`,`messageId`);--> statement-breakpoint
CREATE TABLE `client_identity` (
	`number` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `client_identity_userId_unique` ON `client_identity` (`userId`);--> statement-breakpoint
CREATE TABLE `message_conversation` (
	`id` text PRIMARY KEY NOT NULL,
	`clientId` text NOT NULL,
	FOREIGN KEY (`clientId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `message_conversation_clientId_unique` ON `message_conversation` (`clientId`);
--> statement-breakpoint
INSERT OR IGNORE INTO client_identity(userId)
SELECT id FROM user WHERE role='client' ORDER BY createdAt,id;
--> statement-breakpoint
CREATE TRIGGER client_identity_after_signup AFTER INSERT ON user
WHEN NEW.role='client'
BEGIN
  INSERT OR IGNORE INTO client_identity(userId) VALUES(NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER client_identity_after_role_change AFTER UPDATE OF role ON user
WHEN NEW.role='client' AND OLD.role<>'client'
BEGIN
  INSERT OR IGNORE INTO client_identity(userId) VALUES(NEW.id);
END;
