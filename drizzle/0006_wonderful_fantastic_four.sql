ALTER TABLE "cycle_entries" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "sort_order" integer DEFAULT 0 NOT NULL;