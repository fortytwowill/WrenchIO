# Security

Report a vulnerability privately through
[GitHub security advisories](https://github.com/fortytwowill/wrenchio/security/advisories/new), not a
public issue.

## Known limits

- The pick lists used to assign work (`/users/mini`, `/teams/mini`) show the whole company's names,
  whatever "view other" says. Phone numbers are left out for people who may not view everyone.
- The pick lists of parts, sets and meters show the whole company's names to anyone who may view that kind
  of record, but no more than the name of a part they may not open; those of assets and locations also to anyone who may create requests or work orders.
- Signing up with a password does not prove who owns the address. (Beside single sign-on it cannot
  create a company at all.) `ALLOWED_ORGANIZATION_ADMINS` limits which addresses can, but whoever
  types a listed address first, before it has an account, gets it.
- Without `INVITATION_VIA_EMAIL` (or with `APP_URL` on localhost) a new account is signed in at once, so
  sign-up says when an address already has one.
- Inviting an address says when it already has an account, in any company. A company gets 20 such answers an
  hour and 50 a day.
- With `ALLOWED_ORGANIZATION_ADMINS` empty, the single sign-on provider can create a company for anyone
  it signs in, one per e-mail domain (public mail domains included). A listed address is not held to
  that, so list the people who need a second one.
- Accounts that Atlas CMMS had already joined to single sign-on keep any password they had. Reset it
  on accounts that use both.
- Sign-in attempts and password reset requests are limited per account and address (an IPv6 /64 counts
  as one), and more loosely per account. Someone with a handful of addresses (one IPv6 connection often
  has 256 /64 blocks) can still block either for as long as they keep at it;
  `DELETE FROM rate_limit_bucket;` clears it.
- The public request form is limited per address, and has a CAPTCHA only when `RECAPTCHA_SECRET_KEY` is
  set.
- Company isolation is checked by the application and by PostgreSQL row-level security (ADR 0010). The
  database part stops a query that forgot its company filter, not SQL injection: injected SQL can change
  the setting that selects the company. Jobs, sign-in and platform administrators work across companies.
- The limit on the health check, `/storage` and the pre-sign-in configuration is kept in memory, so it
  is per process and they answer without the database. It remembers the 50,000 addresses seen last.
- An API key can do what its owner can, also invite people and, where administrators may, set another
  person's password. Someone who had an administrator's key may have made themselves an account that
  outlasts it: after deleting a leaked key, review the company's people and invitations.
