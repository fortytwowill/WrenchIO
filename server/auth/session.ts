import { APIError } from "better-auth/api";
import { fromNodeHeaders } from "better-auth/node";
import type { Request, Response } from "express";
import { HttpError } from "../lib/errors.ts";
import { auth } from "./auth.ts";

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
    // The session hook refuses disabled accounts.
    if (error instanceof APIError) throw new HttpError(403, "errors.accountDisabled");
    throw error;
  }
}
