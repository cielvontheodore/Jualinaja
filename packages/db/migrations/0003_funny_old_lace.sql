CREATE TABLE `sync_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`mutation_id` text NOT NULL,
	`entity` text NOT NULL,
	`row_id` text,
	`code` text NOT NULL,
	`message` text,
	`local` text,
	`remote` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `orders` ADD `needs_review` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `needs_review_reason` text;--> statement-breakpoint
ALTER TABLE `outbox` ADD `business_id` text;