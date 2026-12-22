// Invisible reCAPTCHA v2 for the public portal, loaded from Google only when a site key is set.
import { useCallback, useRef, type RefObject } from "react";

type Grecaptcha = {
  ready: (run: () => void) => void;
  render: (box: HTMLElement, options: Record<string, unknown>) => number;
  execute: (id: number) => void;
  reset: (id: number) => void;
};
declare global {
  interface Window {
    grecaptcha?: Grecaptcha;
  }
}

const load = () =>
  new Promise<Grecaptcha>((resolve, reject) => {
    const done = () => window.grecaptcha!.ready(() => resolve(window.grecaptcha!));
    if (window.grecaptcha) return done();
    const script = document.createElement("script");
    script.src = "https://www.google.com/recaptcha/api.js?render=explicit";
    script.async = true;
    script.onload = done;
    script.onerror = () => {
      script.remove();
      reject(new Error("recaptcha"));
    };
    document.head.append(script);
  });

/** Returns a function that resolves to a fresh token, or null when no key is configured. */
export function useRecaptcha(siteKey: string | null | undefined, box: RefObject<HTMLDivElement | null>) {
  const widget = useRef<number | null>(null);
  const pending = useRef<{ resolve: (token: string) => void; reject: (e: Error) => void } | null>(null);
  return useCallback(async () => {
    if (!siteKey) return null;
    const captcha = await load();
    const fail = () => pending.current?.reject(new Error("recaptcha"));
    widget.current ??= captcha.render(box.current!, {
      sitekey: siteKey,
      size: "invisible",
      callback: (token: string) => pending.current?.resolve(token),
      "error-callback": fail,
      "expired-callback": fail,
    });
    const id = widget.current;
    // Tokens are single use.
    captcha.reset(id);
    return new Promise<string>((resolve, reject) => {
      pending.current = { resolve, reject };
      captcha.execute(id);
    });
  }, [siteKey, box]);
}
