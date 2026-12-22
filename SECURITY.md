# Security

Report a vulnerability privately through
[GitHub security advisories](https://github.com/fortytwowill/wrenchio/security/advisories/new), not a
public issue.

## Known limits

- The pick lists used to assign work (`/users/mini`, `/teams/mini`, `/vendors/mini`, `/customers/mini`)
  show the whole company's names, whatever "view other" says.
- Sign-up does not prove who owns an address without `INVITATION_VIA_EMAIL`. Single sign-on will not
  join such an account until its owner resets the password by e-mail. Set `ALLOWED_ORGANIZATION_ADMINS`
  so strangers cannot create a company.
- Accounts created before addresses were marked as proven count as proven.
- Company isolation is enforced by the application, not by the database (ADR 0005).
- Rate limits are kept in memory, so they are per process.
