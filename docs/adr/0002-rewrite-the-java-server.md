# 0002. Rewrite the Java server in TypeScript

Status: accepted by the owner, 2026-12-22.

The Atlas server was Java 17 and Spring Boot (53,000 lines, 388 endpoints). None of the siblings uses
Java. Options were to upgrade it in place or rewrite it on the sibling stack; the owner chose the
rewrite (Express 5, Drizzle, Better Auth, pg-boss).

Paths, request bodies and response shapes were kept, now under `/api`, so existing integrations keep
working. Parity was checked endpoint by endpoint against the running Java server before it was removed.

Dropped with the owner's approval: billing (Paddle), subscription plans, licence server, demo company
generator, the SendGrid SDK (use SMTP), the React Native app with Expo push and offline sync endpoints,
the websocket channel, the previous web app and the vendor's marketing site.
