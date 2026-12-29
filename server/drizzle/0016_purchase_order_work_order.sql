CREATE TABLE "purchase_order_work_order" (
	"purchase_order_id" bigint NOT NULL,
	"work_order_id" bigint NOT NULL,
	CONSTRAINT "pk_purchase_order_work_order" PRIMARY KEY("purchase_order_id","work_order_id")
);
--> statement-breakpoint
ALTER TABLE "purchase_order_work_order" ADD CONSTRAINT "fk_po_wo_purchase_order" FOREIGN KEY ("purchase_order_id") REFERENCES "public"."purchase_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order_work_order" ADD CONSTRAINT "fk_po_wo_work_order" FOREIGN KEY ("work_order_id") REFERENCES "public"."work_order"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_po_wo_work_order" ON "purchase_order_work_order" USING btree ("work_order_id" int8_ops);