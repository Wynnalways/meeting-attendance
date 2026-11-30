ALTER TABLE `meetings` ADD `meeting_type` text DEFAULT 'meeting' NOT NULL;--> statement-breakpoint
ALTER TABLE `meetings` ADD `trainer` text DEFAULT '' NOT NULL;