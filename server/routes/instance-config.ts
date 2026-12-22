/** What the sign-in page needs to know about this installation. */
import { Router } from "express";
import { limitPublicRead } from "../auth/require-actor.ts";
import { config } from "../config.ts";

export const publicRouter = Router();

publicRouter.get("/instance-config", limitPublicRead, (_req, res) =>
  void res.json({
    ldapEnabled: Boolean(config.LDAP_URL),
    passwordMinLength: config.PASSWORD_MIN_LENGTH,
    /** Public half of reCAPTCHA; the request portal shows the challenge when it is set. */
    recaptchaSiteKey: config.RECAPTCHA_SITE_KEY ?? null,
  }),
);
