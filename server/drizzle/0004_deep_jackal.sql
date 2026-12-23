CREATE TABLE "auth_rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "auth_rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "rate_limit_bucket" (
	"key" text PRIMARY KEY NOT NULL,
	"tokens" double precision[] NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
-- Accounts made before addresses were proven all say they are. Those with only a password now have to
-- prove it (by resetting it) before single sign-on joins them; a directory or provider already did.
UPDATE "user" SET "email_verified" = false
WHERE "email_verified"
  AND NOT EXISTS (SELECT 1 FROM "account" WHERE "account"."user_id" = "user"."id" AND "account"."provider_id" <> 'credential')
  AND NOT EXISTS (SELECT 1 FROM "own_user" WHERE "own_user"."auth_user_id" = "user"."id" AND "own_user"."sso_provider" = 'LDAP');
