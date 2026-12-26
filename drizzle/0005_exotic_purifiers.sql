ALTER TABLE "todo_items" DROP CONSTRAINT "todo_items_cycle_id_billing_cycles_id_fk";
--> statement-breakpoint
ALTER TABLE "todo_items" ALTER COLUMN "cycle_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "todo_items" ADD COLUMN "source_entry_id" integer;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_source_entry_id_cycle_entries_id_fk" FOREIGN KEY ("source_entry_id") REFERENCES "public"."cycle_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_cycle_id_billing_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."billing_cycles"("id") ON DELETE set null ON UPDATE no action;