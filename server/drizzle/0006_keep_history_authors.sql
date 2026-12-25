ALTER TABLE "comment" DROP CONSTRAINT "fk_comment_user";
--> statement-breakpoint
ALTER TABLE "work_order_history" DROP CONSTRAINT "fkggkgvrsfxoevabt4igrse99m3";
--> statement-breakpoint
ALTER TABLE "comment" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "work_order_history" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "comment" ADD CONSTRAINT "fk_comment_user" FOREIGN KEY ("user_id") REFERENCES "public"."own_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_history" ADD CONSTRAINT "fkggkgvrsfxoevabt4igrse99m3" FOREIGN KEY ("user_id") REFERENCES "public"."own_user"("id") ON DELETE set null ON UPDATE no action;