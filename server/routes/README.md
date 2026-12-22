# Route modules

Every `*.ts` file here is mounted automatically under `/api`. Export `router` (signed-in people and
API keys; `req.actor` is set) and/or `publicRouter` (no sign-in; validate and rate-limit yourself).
