CREATE TABLE "ai_setting" (
	"company_id" bigint PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"endpoint" varchar(500) DEFAULT '' NOT NULL,
	"model" varchar(200) DEFAULT '' NOT NULL,
	"api_key" text DEFAULT '' NOT NULL,
	"updated_by" bigint,
	"updated_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_setting" ADD CONSTRAINT "fk_ai_setting_company" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;