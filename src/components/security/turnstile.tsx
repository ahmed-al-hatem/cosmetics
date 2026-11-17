"use client";

import { useCallback, useEffect, useRef } from "react";
import Script from "next/script";

/** واجهة Turnstile بالمتصفح (render=explicit) — بس اللي منستخدمه */
type TurnstileApi = {
  render: (
    el: HTMLElement,
    options: {
      sitekey: string;
      language?: string;
      appearance?: "always" | "execute" | "interaction-only";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** أقصى انتظار لتوكن (التحقق عادة بيخلص بثانية أو تنتين وهو مخفي) */
const TOKEN_TIMEOUT_MS = 20_000;

/**
 * Cloudflare Turnstile بدون مكتبة: السكربت (مسموح بالـ CSP) + render صريح بالحاوية.
 * `appearance: "interaction-only"` ← مخفي إلا إذا Cloudflare احتاج تفاعل من الزائر.
 * `getToken()` بيستنى التوكن إذا لسا ما جاهز (null بعد المهلة)، والتوكن لاستخدام واحد:
 * بعد كل إرسال للسيرفر `reset()` بيجيب واحد جديد.
 */
export function useTurnstile(siteKey: string, language: string) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiters = useRef<((token: string) => void)[]>([]);

  const renderWidget = useCallback(() => {
    const api = window.turnstile;
    if (!api || !containerRef.current || widgetId.current) return;
    widgetId.current = api.render(containerRef.current, {
      sitekey: siteKey,
      language,
      appearance: "interaction-only",
      callback: (value) => {
        token.current = value;
        for (const resolve of waiters.current.splice(0)) resolve(value);
      },
      "expired-callback": () => {
        token.current = null;
      },
      "error-callback": () => {
        token.current = null;
      },
    });
  }, [siteKey, language]);

  useEffect(() => {
    // السكربت محمّل من صفحة قبل (تنقّل بالكلاينت)
    renderWidget();
    return () => {
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
      token.current = null;
    };
  }, [renderWidget]);

  const getToken = useCallback(async (): Promise<string | null> => {
    if (token.current) return token.current;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        waiters.current = waiters.current.filter((w) => w !== done);
        resolve(null);
      }, TOKEN_TIMEOUT_MS);
      const done = (value: string) => {
        clearTimeout(timer);
        resolve(value);
      };
      waiters.current.push(done);
    });
  }, []);

  const reset = useCallback(() => {
    token.current = null;
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, []);

  const widget = (
    <>
      <Script src={SCRIPT_SRC} strategy="afterInteractive" onReady={renderWidget} />
      <div ref={containerRef} className="empty:hidden" />
    </>
  );

  return { widget, getToken, reset };
}
