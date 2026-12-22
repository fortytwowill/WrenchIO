import { readFileSync } from "node:fs";
import { config } from "../config.ts";
import { badRequest } from "../lib/errors.ts";

/** Java's security.password.* settings, same defaults. */
export const MIN_PASSWORD_LENGTH = config.PASSWORD_MIN_LENGTH;
export const MAX_PASSWORD_LENGTH = config.PASSWORD_MAX_LENGTH;

const common = new Set(
  config.PASSWORD_CHECK_COMMON === "false"
    ? []
    : readFileSync(new URL("./common-passwords.txt", import.meta.url), "utf8")
        .split("\n")
        .map((line) => line.trim().toLowerCase())
        .filter(Boolean),
);

export function passwordProblem(password: string): { key: string; params?: Record<string, unknown> } | null {
  if (password.length < MIN_PASSWORD_LENGTH) return { key: "accounts.passwordTooShort", params: { min: MIN_PASSWORD_LENGTH } };
  if (password.length > MAX_PASSWORD_LENGTH) return { key: "accounts.passwordTooLong", params: { max: MAX_PASSWORD_LENGTH } };
  if (common.has(password.toLowerCase())) return { key: "accounts.passwordTooCommon" };
  if (new Set(password).size === 1) return { key: "accounts.passwordRepeated" };
  return null;
}

export function assertValidPassword(password: string): void {
  const problem = passwordProblem(password);
  if (problem) throw badRequest(problem.key, problem.params);
}

export const hashPassword = (password: string): Promise<string> => Bun.password.hash(password);
/** Verifies the argon2id hashes made here and the BCrypt hashes carried over from the Java app. */
export const verifyPassword = (password: string, hash: string): Promise<boolean> => Bun.password.verify(password, hash);
