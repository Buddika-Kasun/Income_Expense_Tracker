CREATE TABLE "billing_cycles" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"start_date" text NOT NULL,
	"end_date" text,
	"expected_end" text NOT NULL,
	"status" text DEFAULT 'RUNNING' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "custom_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"icon" text DEFAULT 'CircleDot' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cycle_entries" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"cycle_id" integer NOT NULL,
	"type_id" integer NOT NULL,
	"entry_kind" text NOT NULL,
	"date" text NOT NULL,
	"name" text NOT NULL,
	"value" double precision NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dashboard_widgets" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"widget_key" text NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"chart_type" text DEFAULT 'bar' NOT NULL,
	"col_span" integer DEFAULT 2 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_visible" boolean DEFAULT true NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "financial_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"title" text NOT NULL,
	"target_amount" double precision NOT NULL,
	"current_amount" double precision DEFAULT 0 NOT NULL,
	"target_date" text NOT NULL,
	"color" text DEFAULT '#10b981' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fixed_checkoffs" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"item_id" integer NOT NULL,
	"month_key" text NOT NULL,
	"is_paid" boolean DEFAULT false NOT NULL,
	"actual_amount" double precision
);
--> statement-breakpoint
CREATE TABLE "fixed_matrix_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"type_id" integer NOT NULL,
	"name" text NOT NULL,
	"planned_value" double precision NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_preferences" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"theme" text DEFAULT 'dark' NOT NULL,
	"accent_color" text DEFAULT '#10b981' NOT NULL,
	"currency_code" text DEFAULT 'LKR' NOT NULL,
	"currency_symbol" text DEFAULT 'Rs' NOT NULL,
	"currency_placement" text DEFAULT 'prefix' NOT NULL,
	"decimal_places" integer DEFAULT 2 NOT NULL,
	"date_format" text DEFAULT 'yyyy-MMM-dd' NOT NULL,
	"matrix_date_format" text DEFAULT 'MMM -yyyy' NOT NULL,
	"include_savings_in_pace" boolean DEFAULT true NOT NULL,
	"active_months" jsonb DEFAULT '["Oct -2026","Nov -2026","Dec -2026"]'::jsonb NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_preferences_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"email" text NOT NULL,
	"name" text DEFAULT '' NOT NULL,
	"avatar_url" text DEFAULT '' NOT NULL,
	"is_admin_claimed" boolean DEFAULT false NOT NULL,
	"is_dev_claimed" boolean DEFAULT false NOT NULL,
	"is_test_account" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_uid_unique" UNIQUE("uid")
);
--> statement-breakpoint
ALTER TABLE "billing_cycles" ADD CONSTRAINT "billing_cycles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_types" ADD CONSTRAINT "custom_types_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycle_entries" ADD CONSTRAINT "cycle_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycle_entries" ADD CONSTRAINT "cycle_entries_cycle_id_billing_cycles_id_fk" FOREIGN KEY ("cycle_id") REFERENCES "public"."billing_cycles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cycle_entries" ADD CONSTRAINT "cycle_entries_type_id_custom_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."custom_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dashboard_widgets" ADD CONSTRAINT "dashboard_widgets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_plans" ADD CONSTRAINT "financial_plans_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_checkoffs" ADD CONSTRAINT "fixed_checkoffs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_checkoffs" ADD CONSTRAINT "fixed_checkoffs_item_id_fixed_matrix_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."fixed_matrix_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_matrix_items" ADD CONSTRAINT "fixed_matrix_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_matrix_items" ADD CONSTRAINT "fixed_matrix_items_type_id_custom_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."custom_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "billing_cycles_user_start_idx" ON "billing_cycles" USING btree ("user_id","start_date");--> statement-breakpoint
CREATE INDEX "custom_types_user_idx" ON "custom_types" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "cycle_entries_cycle_date_idx" ON "cycle_entries" USING btree ("cycle_id","date");--> statement-breakpoint
CREATE INDEX "dashboard_widgets_user_order_idx" ON "dashboard_widgets" USING btree ("user_id","sort_order");--> statement-breakpoint
CREATE INDEX "financial_plans_user_idx" ON "financial_plans" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fixed_checkoffs_item_month_uidx" ON "fixed_checkoffs" USING btree ("item_id","month_key");--> statement-breakpoint
CREATE INDEX "fixed_matrix_items_user_idx" ON "fixed_matrix_items" USING btree ("user_id");