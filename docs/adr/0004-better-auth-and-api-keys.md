# 0004. Sessions by Better Auth; API keys unchanged

Status: accepted, 2026-12-22.

Better Auth replaces the hand-rolled JWT and refresh tokens, as in all three siblings: HTTP-only cookie
sessions that can be revoked. Each `own_user` got a sign-in identity; BCrypt hashes are verified as
they are, so nobody resets a password. New hashes are Argon2id.

API keys are still `x-api-key`, stored as base64 SHA-256, so issued keys keep working. Scripts that
signed in with `/auth/signin` and used the bearer token must use an API key.
