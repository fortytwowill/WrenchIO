import { APIError } from "better-auth/api";
import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";
import { HttpError } from "../lib/errors.ts";
import { auth, WRONG_PASSWORD } from "./auth.ts";

/** Signs the browser in as an identity the caller has already authorised, by setting its cookie. */
export async function startSession(req: Request, res: Response, authUserId: string | null): Promise<void> {
  if (!authUserId) throw new HttpError(403, "errors.accountDisabled");
  try {
    const { headers } = await auth.api.startSession({
      body: { userId: authUserId },
      headers: fromNodeHeaders(req.headers),
      returnHeaders: true,
    });
    res.append("set-cookie", headers.getSetCookie());
  } catch (error) {
    // The session hook refuses disabled accounts, and unconfirmed ones as if the password were wrong.
    if (error instanceof APIError)
      throw new HttpError(403, error.body?.code === WRONG_PASSWORD.code ? "accounts.invalidCredentials" : "errors.accountDisabled");
    throw error;
  }
}
