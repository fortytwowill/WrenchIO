CREATE TABLE "schedule_state" (
	"schedule_id" bigint PRIMARY KEY NOT NULL,
	"fired_up_to" timestamp,
	"notified_up_to" timestamp
);
--> statement-breakpoint
ALTER TABLE "schedule_state" ADD CONSTRAINT "schedule_state_schedule_id_schedule_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "public"."schedule"("id") ON DELETE cascade ON UPDATE no action;