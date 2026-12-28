ALTER TABLE "request" DROP CONSTRAINT "fk_request_audio_description";
--> statement-breakpoint
ALTER TABLE "workflow_condition" DROP CONSTRAINT "fk7mrdl03tbxy73louegqmtff5y";
--> statement-breakpoint
ALTER TABLE "workflow_condition" DROP CONSTRAINT "fkbn902y2gyu5mrf43spdiw8duo";
--> statement-breakpoint
ALTER TABLE "workflow_condition" DROP CONSTRAINT "fkexm8hsr4hficvbx66p66asyhs";
--> statement-breakpoint
ALTER TABLE "workflow_condition" DROP CONSTRAINT "fkhsrmx7f4fbfh4g1jdo5vray90";
--> statement-breakpoint
ALTER TABLE "workflow_condition" DROP CONSTRAINT "fkoueqwngifye55uqf2pj5u0257";
--> statement-breakpoint
ALTER TABLE "workflow_condition" DROP CONSTRAINT "fkr0f6t6jua29he3jhq40ty7wkc";
--> statement-breakpoint
ALTER TABLE "workflow_condition" DROP CONSTRAINT "fks9hh8bjsvrt9f5od4uyyw0j6c";
--> statement-breakpoint
ALTER TABLE "workflow_condition" DROP CONSTRAINT "fktqo77yorjst58d6j6rovs4yi7";
--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "fk_request_audio_description" FOREIGN KEY ("audio_description_id") REFERENCES "public"."file"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_condition" ADD CONSTRAINT "fk7mrdl03tbxy73louegqmtff5y" FOREIGN KEY ("team_id") REFERENCES "public"."team"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_condition" ADD CONSTRAINT "fkbn902y2gyu5mrf43spdiw8duo" FOREIGN KEY ("part_id") REFERENCES "public"."part"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_condition" ADD CONSTRAINT "fkexm8hsr4hficvbx66p66asyhs" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendor"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_condition" ADD CONSTRAINT "fkhsrmx7f4fbfh4g1jdo5vray90" FOREIGN KEY ("asset_id") REFERENCES "public"."asset"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_condition" ADD CONSTRAINT "fkoueqwngifye55uqf2pj5u0257" FOREIGN KEY ("location_id") REFERENCES "public"."location"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_condition" ADD CONSTRAINT "fkr0f6t6jua29he3jhq40ty7wkc" FOREIGN KEY ("purchase_order_category_id") REFERENCES "public"."purchase_order_category"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_condition" ADD CONSTRAINT "fks9hh8bjsvrt9f5od4uyyw0j6c" FOREIGN KEY ("user_id") REFERENCES "public"."own_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_condition" ADD CONSTRAINT "fktqo77yorjst58d6j6rovs4yi7" FOREIGN KEY ("work_order_category_id") REFERENCES "public"."work_order_category"("id") ON DELETE set null ON UPDATE no action;