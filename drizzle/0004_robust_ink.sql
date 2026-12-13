CREATE TABLE "todo_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"schedule_id" integer,
	"cycle_id" integer NOT NULL,
	"type_id" integer NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"planned_date" text NOT NULL,
	"planned_amount" double precision NOT NULL,
	"actual_date" text,
	"actual_amount" double precision,
	"is_paid" boolean DEFAULT false NOT NULL,
	"is_frozen" boolean DEFAULT true NOT NULL,
	"ledger_entry_id" integer,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "todo_schedules" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"type_id" integer NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"planned_amount" double precision NOT NULL,
	"is_frozen" boolean DEFAULT true NOT NULL,
	"start_date" text NOT NULL,
	"schedule_type" text DEFAULT 'ONCE' NOT NULL,
	"frequency" text,
	"custom_interval_days" integer,
	"repeat_end_date" text,
	"excluded_dates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "country" text DEFAULT 'Sri Lanka' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD COLUMN "timezone" text DEFAULT 'Asia/Colombo' NOT NULL;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_schedule_id_todo_schedules_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."todo_schedules"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_cycle_id_billing_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."billing_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_type_id_custom_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."custom_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_items" ADD CONSTRAINT "todo_items_ledger_entry_id_cycle_entries_id_fk" FOREIGN KEY ("ledger_entry_id") REFERENCES "public"."cycle_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_schedules" ADD CONSTRAINT "todo_schedules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "todo_schedules" ADD CONSTRAINT "todo_schedules_type_id_custom_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."custom_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "todo_items_user_date_idx" ON "todo_items" USING btree ("user_id","planned_date");--> statement-breakpoint
CREATE INDEX "todo_items_cycle_idx" ON "todo_items" USING btree ("cycle_id");--> statement-breakpoint
CREATE INDEX "todo_items_schedule_date_idx" ON "todo_items" USING btree ("schedule_id","planned_date");--> statement-breakpoint
CREATE INDEX "todo_schedules_user_idx" ON "todo_schedules" USING btree ("user_id");