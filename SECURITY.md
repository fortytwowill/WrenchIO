# Security

Report a vulnerability privately through
[GitHub security advisories](https://github.com/fortytwowill/wrenchio/security/advisories/new), not a
public issue.

## Known limits

- The pick lists used to assign work (`/users/mini`, `/teams/mini`) show the whole company's names,
  whatever "view other" says.
- Sign-up does not prove who owns an address without `INVITATION_VIA_EMAIL`. Set
  `ALLOWED_ORGANIZATION_ADMINS` so strangers cannot create a company.
- Company isolation is enforced by the application, not by the database (ADR 0005).
- The limit on the health check, `/storage` and the pre-sign-in configuration is kept in memory, so it
  is per process and they answer without the database.
