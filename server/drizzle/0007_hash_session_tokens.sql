-- The database keeps only the hash of a session token (server/auth/session-storage.ts), so signed-in people stay signed in.
UPDATE session SET token = encode(sha256(convert_to(token,'UTF8')),'hex');
