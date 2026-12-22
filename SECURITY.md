# Security

Report a vulnerability privately through
[GitHub security advisories](https://github.com/fortytwowill/wrenchio/security/advisories/new), not a
public issue.

## Known limits, carried over from Atlas CMMS

- A role that is not Requester and lacks "view work orders" can still find the company's work orders by
  searching.
- Removing a part from a work order through the list update does not return it to stock; deleting the
  line does.
- Every role, including Requester, can create a floor plan.
- View-only users can add, edit and delete meter readings, comment and send reports.
- A public portal without an asset field still lists the company's assets and accepts an asset id.
- A low-stock notice is not shown in the app to the person who used the part.
- Making a record its own ancestor is refused with a server error (500).
- Work orders that a person cannot open directly are still listed under their asset, location or part,
  and linking two work orders shows the other one's title, status and due date.
- Some lists ignore "view other" (preventive maintenances, sub-assets, vendors, people, teams).
- Replies for costs and labour carry the whole record of the person, including e-mail, hourly rate and
  role.
- People can change their own hourly rate.
- A requester can reopen their own rejected request by editing it.
- `POST /files/upload?bypass=true&taskId=N` attaches a file to a task without the file permission.
- Adding a part line through `POST /part-quantities` does not take stock, but deleting it returns it.
- An invitation link stays usable after the person who sent it is disabled.
- Sign-up does not prove who owns an address (without `INVITATION_VIA_EMAIL`). With single sign-on,
  someone who registers another person's address first receives that person's sign-in. Set
  `ALLOWED_ORGANIZATION_ADMINS` so strangers cannot create a company.
- An account activation link and an account deletion link are accepted by each other's address.
- A webhook address is checked before sending, but a host that changes its DNS answer in between can
  still reach a private address.
- The configuration endpoints (`/auth/providers`, `/instance-config`, `/bug-reports/limits`), the
  health check and `/storage` are not rate limited by the application.

## Known limits of this version

- Company isolation is enforced by the application, not by the database (ADR 0005).
- Rate limits are kept in memory, so they are per process.
