"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, ImagePlus, KeyRound, Languages, LoaderCircle, Moon, ShieldCheck, Sparkles, Sun } from "lucide-react";
import { toast } from "sonner";

import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BRAND_NAME, BRAND_TAGLINE } from "@/constants/brand";
import { login } from "@/lib/api";
import { usePreferences } from "@/lib/preferences";
import { useRedirectIfAuthenticated } from "@/lib/use-auth-guard";
import { getDefaultRouteForRole, setStoredAuthSession } from "@/store/auth";

export default function LoginPage() {
  const router = useRouter();
  const [authKey, setAuthKey] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { isCheckingAuth } = useRedirectIfAuthenticated();
  const { language, setLanguage, theme, toggleTheme, text } = usePreferences();

  const handleLogin = async () => {
    const normalizedAuthKey = authKey.trim();
    if (!normalizedAuthKey) {
      toast.error(text.login.emptyKey);
      return;
    }

    setIsSubmitting(true);
    try {
      const data = await login(normalizedAuthKey);
      await setStoredAuthSession({
        key: normalizedAuthKey,
        role: data.role,
        subjectId: data.subject_id,
        name: data.name,
      });
      router.replace(getDefaultRouteForRole(data.role));
    } catch (error) {
      const message = error instanceof Error ? error.message : text.login.failed;
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div data-login-page className="grid min-h-dvh w-full place-items-center bg-slate-50 px-4 py-6 dark:bg-slate-950">
        <LoaderCircle className="size-5 animate-spin text-cyan-200" />
        <span className="sr-only">{text.login.loading}</span>
      </div>
    );
  }

  return (
    <div data-login-page className="relative isolate min-h-dvh overflow-hidden bg-slate-50 px-4 py-6 text-slate-950 dark:bg-[#020617] dark:text-white sm:px-6 lg:px-8">
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(135deg,rgba(240,249,255,0.92)_0%,rgba(248,250,252,0.98)_46%,rgba(236,254,255,0.88)_100%)] dark:bg-[linear-gradient(135deg,rgba(8,47,73,0.88)_0%,rgba(2,6,23,0.98)_42%,rgba(15,23,42,0.96)_100%)]" />
      <div className="absolute inset-0 -z-10 opacity-[0.18] [background-image:linear-gradient(rgba(15,23,42,0.12)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.12)_1px,transparent_1px)] [background-size:46px_46px] dark:[background-image:linear-gradient(rgba(148,163,184,0.20)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.20)_1px,transparent_1px)]" />
      <div className="absolute inset-x-0 top-0 -z-10 h-px bg-gradient-to-r from-transparent via-cyan-500/70 to-transparent dark:via-cyan-200/70" />
      <div className="absolute right-4 top-4 z-10 flex items-center gap-2 sm:right-6 sm:top-6">
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur transition hover:bg-white dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.10]"
          onClick={() => setLanguage(language === "en" ? "zh" : "en")}
          aria-label={text.nav.language}
        >
          <Languages className="size-4" />
          {language === "en" ? "EN" : "中文"}
        </button>
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white/80 px-3 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur transition hover:bg-white dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.10]"
          onClick={toggleTheme}
          aria-label={text.nav.theme}
        >
          {theme === "dark" ? <Moon className="size-4" /> : <Sun className="size-4" />}
          {theme === "dark" ? text.nav.dark : text.nav.light}
        </button>
      </div>

      <div className="mx-auto grid min-h-dvh w-full max-w-6xl items-center gap-8 py-8 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="hidden lg:block">
          <div className="flex items-center gap-3">
            <BrandMark className="size-12" />
            <div>
              <div className="text-2xl font-semibold tracking-tight">{BRAND_NAME}</div>
              <div className="text-sm text-cyan-700/70 dark:text-cyan-100/60">{BRAND_TAGLINE}</div>
            </div>
          </div>

          <div className="mt-12 max-w-[560px]">
            <p className="text-sm uppercase tracking-[0.42em] text-cyan-700/70 dark:text-cyan-200/70">{text.login.eyebrow}</p>
            <h1 className="mt-4 text-5xl font-semibold leading-[1.02] tracking-tight text-slate-950 dark:text-white">
              {text.login.headlinePrefix}
              <span className="block text-cyan-700 dark:text-cyan-100">{text.login.headlineAccent}</span>
            </h1>
            <p className="mt-5 max-w-md text-base leading-7 text-slate-600 dark:text-slate-300">{text.login.description}</p>
          </div>

          <div className="mt-12 grid max-w-[590px] grid-cols-[1fr_0.74fr] gap-3">
            <div className="rounded-lg border border-slate-200 bg-white/80 p-3 shadow-[0_24px_90px_rgba(15,23,42,0.10)] backdrop-blur dark:border-white/10 dark:bg-white/[0.055] dark:shadow-[0_24px_90px_rgba(0,0,0,0.35)]">
              <div className="aspect-[4/3] rounded-md border border-cyan-500/20 bg-[linear-gradient(145deg,rgba(14,165,233,0.20),rgba(255,255,255,0.92)_46%,rgba(124,58,237,0.16))] p-4 dark:border-cyan-200/15 dark:bg-[linear-gradient(145deg,rgba(8,145,178,0.36),rgba(15,23,42,0.86)_46%,rgba(124,58,237,0.28))]">
                <div className="flex h-full flex-col justify-between">
                  <div className="flex justify-between">
                    <span className="inline-flex size-10 items-center justify-center rounded-md border border-cyan-500/20 bg-cyan-500/10 text-cyan-700 dark:border-white/15 dark:bg-white/10 dark:text-cyan-100">
                      <ImagePlus className="size-5" />
                    </span>
                    <span className="h-2 w-24 rounded-full bg-cyan-500/35 dark:bg-cyan-100/50" />
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <span className="h-20 rounded-md bg-slate-900/[0.08] dark:bg-white/[0.12]" />
                    <span className="h-20 rounded-md bg-cyan-500/15 dark:bg-cyan-200/20" />
                    <span className="h-20 rounded-md bg-violet-500/[0.14] dark:bg-violet-200/[0.18]" />
                  </div>
                </div>
              </div>
            </div>
            <div className="grid gap-3">
              <div className="rounded-lg border border-slate-200 bg-white/80 p-4 backdrop-blur dark:border-white/10 dark:bg-white/[0.055]">
                <Sparkles className="size-5 text-cyan-700 dark:text-cyan-200" />
                <div className="mt-8 h-2 rounded-full bg-slate-900/[0.12] dark:bg-white/[0.18]" />
                <div className="mt-3 h-2 w-2/3 rounded-full bg-cyan-500/[0.28] dark:bg-cyan-200/[0.35]" />
              </div>
              <div className="rounded-lg border border-slate-200 bg-white/80 p-4 backdrop-blur dark:border-white/10 dark:bg-white/[0.055]">
                <ShieldCheck className="size-5 text-cyan-700 dark:text-cyan-200" />
                <div className="mt-8 h-2 rounded-full bg-slate-900/[0.12] dark:bg-white/[0.18]" />
                <div className="mt-3 h-2 w-1/2 rounded-full bg-cyan-500/[0.28] dark:bg-cyan-200/[0.35]" />
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-[440px]">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <BrandMark className="size-11" />
            <div>
              <div className="text-xl font-semibold tracking-tight">{BRAND_NAME}</div>
              <div className="text-xs text-cyan-700/70 dark:text-cyan-100/60">{BRAND_TAGLINE}</div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white/88 p-5 shadow-[0_28px_100px_rgba(15,23,42,0.12)] backdrop-blur-xl dark:border-white/[0.12] dark:bg-slate-950/[0.72] dark:shadow-[0_28px_100px_rgba(0,0,0,0.48)] sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-cyan-700 dark:text-cyan-100/70">{text.login.secureAccess}</p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">{text.login.title}</h2>
              </div>
              <span className="inline-flex size-11 items-center justify-center rounded-lg border border-cyan-500/20 bg-cyan-500/10 text-cyan-700 dark:border-cyan-200/20 dark:bg-cyan-200/10 dark:text-cyan-100">
                <KeyRound className="size-5" />
              </span>
            </div>

            <div className="mt-8 space-y-3">
              <label htmlFor="auth-key" className="block text-sm font-medium text-slate-700 dark:text-slate-200">
                {text.login.keyLabel}
              </label>
              <Input
                id="auth-key"
                type="password"
                autoComplete="current-password"
                value={authKey}
                onChange={(event) => setAuthKey(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    void handleLogin();
                  }
                }}
                placeholder={text.login.keyPlaceholder}
                className="h-12 rounded-lg border-slate-200 bg-white px-4 text-base text-slate-950 placeholder:text-slate-400 focus-visible:border-cyan-500/70 focus-visible:ring-cyan-500/20 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-white dark:placeholder:text-slate-500 dark:focus-visible:border-cyan-200/70 dark:focus-visible:ring-cyan-200/20"
              />
            </div>

            <Button
              className="mt-5 h-12 w-full rounded-lg border border-cyan-500/20 bg-cyan-600 text-white shadow-[0_18px_46px_rgba(14,165,233,0.18)] hover:bg-cyan-500 dark:border-cyan-200/30 dark:bg-cyan-300/14 dark:text-cyan-50 dark:shadow-[0_18px_46px_rgba(34,211,238,0.10)] dark:hover:border-cyan-200/45 dark:hover:bg-cyan-300/22"
              onClick={() => void handleLogin()}
              disabled={isSubmitting}
            >
              {isSubmitting ? <LoaderCircle className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
              {isSubmitting ? text.login.submitting : text.login.submit}
            </Button>

            <div className="mt-5 flex items-center gap-2 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-500 dark:border-white/10 dark:text-slate-400">
              <ShieldCheck className="size-4 shrink-0 text-cyan-600 dark:text-cyan-200/80" />
              <span>{text.login.helper}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
