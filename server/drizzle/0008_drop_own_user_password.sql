-- Sign-in reads account.password, and own_user.password only mirrored it. First give every sign-in
-- identity without a password account one holding the mirrored hash. Not people opened by single
-- sign-on who sign in through their provider: their column held a hash of a random UUID, and a
-- password account would make `auth:prove` remove the provider link, their only way in.
INSERT INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
SELECT gen_random_uuid()::text, u.auth_user_id, 'credential', u.auth_user_id, u.password, now(), now()
FROM own_user u
WHERE u.auth_user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM account a WHERE a.user_id = u.auth_user_id AND a.provider_id = 'credential')
  AND NOT (u.created_via_sso AND EXISTS (SELECT 1 FROM account a WHERE a.user_id = u.auth_user_id AND a.provider_id <> 'credential'));
--> statement-breakpoint
-- Stop, and roll everything back, rather than lose a password.
DO $$
DECLARE lost bigint;
BEGIN
  SELECT count(*) INTO lost FROM own_user u
  WHERE u.password IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM account a WHERE a.user_id = u.auth_user_id AND a.provider_id = 'credential' AND a.password IS NOT NULL)
    AND NOT (u.created_via_sso AND EXISTS (SELECT 1 FROM account a WHERE a.user_id = u.auth_user_id AND a.provider_id <> 'credential'));
  IF lost > 0 THEN
    RAISE EXCEPTION 'own_user.password was not dropped: % person(s) have a password no credential account holds (no sign-in identity, or a credential account without a password)', lost;
  END IF;
END $$;
--> statement-breakpoint
ALTER TABLE own_user DROP COLUMN password;
