ALTER TABLE "part" DROP CONSTRAINT "fk_part_category";
--> statement-breakpoint
ALTER TABLE "request_portal" DROP CONSTRAINT "fk_request_portal_company";
--> statement-breakpoint
ALTER TABLE "request_portal_field" DROP CONSTRAINT "fk_request_portal_field_request_portal";
--> statement-breakpoint
ALTER TABLE "request_portal_field" DROP CONSTRAINT "fk_request_portal_field_company";
--> statement-breakpoint
ALTER TABLE "task_base" DROP CONSTRAINT "fkfcyjas01bhns54mn9uxk3xqx8";
--> statement-breakpoint
ALTER TABLE "task_base" DROP CONSTRAINT "fkgtij68ko3kykqk1od01ahoudg";
--> statement-breakpoint
ALTER TABLE "part" ADD CONSTRAINT "fk_part_category" FOREIGN KEY ("category_id") REFERENCES "public"."part_category"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_portal" ADD CONSTRAINT "fk_request_portal_company" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_portal_field" ADD CONSTRAINT "fk_request_portal_field_request_portal" FOREIGN KEY ("request_portal_id") REFERENCES "public"."request_portal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_portal_field" ADD CONSTRAINT "fk_request_portal_field_company" FOREIGN KEY ("company_id") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_base" ADD CONSTRAINT "fkfcyjas01bhns54mn9uxk3xqx8" FOREIGN KEY ("asset_id") REFERENCES "public"."asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "task_base" ADD CONSTRAINT "fkgtij68ko3kykqk1od01ahoudg" FOREIGN KEY ("meter_id") REFERENCES "public"."meter"("id") ON DELETE set null ON UPDATE no action;