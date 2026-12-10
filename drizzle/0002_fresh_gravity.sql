CREATE TABLE "import_batches" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"target" text NOT NULL,
	"file_name" text DEFAULT 'Spreadsheet Import' NOT NULL,
	"cycle_id" integer,
	"summary" text DEFAULT '' NOT NULL,
	"imported_count" integer DEFAULT 0 NOT NULL,
	"created_entry_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"matrix_snapshot" jsonb DEFAULT 'null'::jsonb,
	"is_undone" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"undone_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_cycle_id_billing_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."billing_cycles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "import_batches_user_created_idx" ON "import_batches" USING btree ("user_id","created_at");