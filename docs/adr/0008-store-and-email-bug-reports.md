# 0008. Bug reports are stored and e-mailed

Status: accepted, 2026-12-22.

SafeOps e-mails reports (its ADR 0013); Waycheck stores and e-mails them. WrenchIO does both: the report
survives a mail outage. It works signed out, because sign-in problems are bugs too, with rate limits.
Screenshots are re-encoded, which removes EXIF data (SafeOps keeps the original bytes for small files).
The page address is sent without query string, which can carry invitation and reset tokens. Only the
platform administrator can list reports.
