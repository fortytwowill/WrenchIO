ALTER TABLE "work_order" ADD COLUMN "overdue_notified_for" timestamp;--> statement-breakpoint
CREATE INDEX "idx_work_order_due_date" ON "work_order" USING btree ("due_date");