# WrenchIO glossary

Words used in code, screens and documents. Screen words are shown in Canadian English.

| Term | Meaning | Avoid |
|---|---|---|
| Company | One organisation and everything it owns. Nothing crosses companies, except through a super account. | tenant, organisation (in code) |
| Super account | A person who may switch into the companies linked to their account. | |
| Platform administrator | The built-in operator account (`superadmin@test.com`), outside any customer company. | super admin of a company |
| User | A person who can sign in. Stored as `own_user`; its sign-in identity is Better Auth's `user`. | |
| Role | A named set of permissions: what a person may create, view, edit and delete. | |
| Requester | A role that can only file requests and follow them. | |
| Work order | A job to do: who, what, where, on which asset, by when. | ticket, job (in code) |
| Saved view | A person's own named copy of the work order list's filters, search, sort and display (list, board, calendar or workload). It stays in their company. | filter preset |
| Task | One step of a work order, with a type and an answer. | |
| Checklist | A reusable list of tasks. | procedure |
| Preventive maintenance | A recurring work order definition with a schedule. | PM plan |
| Schedule | When a preventive maintenance runs: daily, weekly, monthly or yearly. | |
| Request | Somebody asking for work; approving it creates a work order. | |
| Request portal | A public page, reached by link or QR code, where anyone can file a request. | |
| Asset | A thing being maintained. Assets form a tree. | equipment (in code) |
| Location | A place. Locations form a tree and can have floor plans. | site (in code) |
| Meter | A value that is read over time; a meter trigger creates a work order past a threshold. | |
| Part | A stocked item. A set (multi-part) groups parts. | item |
| Purchase order | An order to a vendor; approval adds the quantities to stock. | |
| Vendor | Supplies parts or services. | supplier (in code) |
| Customer | Somebody the company does work for. | client |
| Custom field | A field a company adds to a record type. | |
| Workflow | An automation: when something happens and conditions hold, do an action. | |
| Assistant | The company's AI chat ("Ask AI"): answers from records the person may see and prepares drafts they review. | AI assistant (in code: `ai-assistant`) |
