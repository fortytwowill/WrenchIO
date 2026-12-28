ALTER TABLE "api_key" ADD COLUMN "switched_from" text;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "switched_from" text;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_switched_from_user_id_fk" FOREIGN KEY ("switched_from") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_switched_from_idx" ON "session" USING btree ("switched_from");--> statement-breakpoint
-- Nothing says which sessions of linked child accounts a super account opened, so those accounts sign in again.
DELETE FROM "session" WHERE "user_id" IN (SELECT u."auth_user_id" FROM "own_user" u JOIN "super_account_relation" r ON r."child_user_id" = u."id");
