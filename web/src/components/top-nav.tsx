"use client";

import Link from "next/link";
import {
  ImageIcon,
  Images,
  Languages,
  LogOut,
  Moon,
  Paintbrush,
  Settings,
  SlidersHorizontal,
  Sun,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import { BrandMark } from "@/components/brand-mark";
import { BRAND_NAME, BRAND_TAGLINE } from "@/constants/brand";
import { getValidatedAuthSession } from "@/lib/auth-session";
import { usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";
import { clearStoredAuthSession, type StoredAuthSession } from "@/store/auth";

const adminNavItems = [
  { href: "/image", labelKey: "create", icon: Paintbrush },
  { href: "/image-manager", labelKey: "library", icon: Images },
  { href: "/logs", labelKey: "activity", icon: ImageIcon },
  { href: "/upstreams", labelKey: "providers", icon: SlidersHorizontal },
  { href: "/settings", labelKey: "settings", icon: Settings },
];

const userNavItems = [{ href: "/image", labelKey: "create", icon: Paintbrush }];

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<StoredAuthSession | null | undefined>(undefined);
  const { language, setLanguage, theme, toggleTheme, text } = usePreferences();

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (pathname === "/login") {
        if (active) setSession(null);
        return;
      }
      const storedSession = await getValidatedAuthSession();
      if (active) setSession(storedSession);
    };
    void load();
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleLogout = async () => {
    await clearStoredAuthSession();
    router.replace("/login");
  };

  if (pathname === "/login" || session === undefined || !session) {
    return null;
  }

  const navItems = session.role === "admin" ? adminNavItems : userNavItems;
  const roleLabel = session.role === "admin" ? text.nav.administrator : text.nav.user;

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-slate-200 bg-white shadow-[18px_0_60px_-48px_rgba(15,23,42,0.28)] dark:border-cyan-300/10 dark:bg-[#04111f] dark:shadow-[18px_0_60px_-48px_rgba(34,211,238,0.45)] lg:flex">
        <div className="px-6 pb-5 pt-6">
          <Link href="/image" className="flex min-h-11 items-center gap-3 text-foreground">
            <BrandMark className="size-10" />
            <span>
              <span className="block text-lg font-semibold tracking-tight">{BRAND_NAME}</span>
              <span className="block text-xs text-muted-foreground">{BRAND_TAGLINE}</span>
            </span>
          </Link>
        </div>
        <nav className="flex flex-1 flex-col border-y border-slate-200 pt-1 dark:border-cyan-300/[0.08]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            const label = text.nav[item.labelKey as keyof typeof text.nav];
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "relative flex min-h-[58px] items-center gap-5 px-8 text-[15px] font-semibold tracking-wide transition",
                  active
                    ? "bg-cyan-500/10 text-cyan-700 before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-cyan-500 dark:bg-cyan-300/[0.16] dark:text-cyan-50 dark:before:bg-cyan-300"
                    : "text-slate-500 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/[0.045] dark:hover:text-slate-100",
                )}
              >
                <Icon className={cn("size-5", active ? "text-cyan-700 dark:text-cyan-100" : "text-slate-400")} />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="space-y-3 border-t border-slate-200 p-5 dark:border-cyan-300/[0.08]">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.055] dark:text-slate-200 dark:hover:bg-white/[0.08]"
              onClick={() => setLanguage(language === "en" ? "zh" : "en")}
              aria-label={text.nav.language}
            >
              <Languages className="size-4" />
              {language === "en" ? "EN" : "中文"}
            </button>
            <button
              type="button"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.08] dark:bg-white/[0.055] dark:text-slate-200 dark:hover:bg-white/[0.08]"
              onClick={toggleTheme}
              aria-label={text.nav.theme}
            >
              {theme === "dark" ? <Moon className="size-4" /> : <Sun className="size-4" />}
              {theme === "dark" ? text.nav.dark : text.nav.light}
            </button>
          </div>

          <div className="flex min-h-14 items-center gap-3 rounded-lg bg-slate-100 px-4 text-slate-800 dark:bg-white/[0.055] dark:text-slate-200">
            <span className="inline-flex size-10 items-center justify-center rounded-full bg-slate-200 text-slate-600 dark:bg-slate-700/70 dark:text-slate-300">
              <UserRound className="size-5" />
            </span>
            <div className="text-sm font-semibold tracking-wide">{roleLabel}</div>
          </div>
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-4 rounded-lg px-4 text-sm font-semibold tracking-wide text-slate-500 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/[0.045] dark:hover:text-slate-100"
            onClick={() => void handleLogout()}
          >
            <LogOut className="size-5" />
            {text.nav.signOut}
          </button>
        </div>
      </aside>

      <header className="sticky top-0 z-30 -mx-3 border-b border-border bg-background/90 px-3 py-3 backdrop-blur sm:-mx-5 sm:px-5 lg:hidden">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <Link href="/image" className="flex items-center gap-2 text-base font-semibold text-foreground">
            <BrandMark className="size-8" />
            {BRAND_NAME}
          </Link>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent/60 hover:text-foreground"
            onClick={() => setLanguage(language === "en" ? "zh" : "en")}
            aria-label={text.nav.language}
          >
            <Languages className="size-5" />
          </button>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent/60 hover:text-foreground"
            onClick={toggleTheme}
            aria-label={text.nav.theme}
          >
            {theme === "dark" ? <Moon className="size-5" /> : <Sun className="size-5" />}
          </button>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent/60 hover:text-foreground"
            onClick={() => void handleLogout()}
            aria-label={text.nav.signOut}
          >
            <LogOut className="size-5" />
          </button>
        </div>
      </header>

      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-background/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur lg:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px] font-medium",
                active ? "text-cyan-700 dark:text-cyan-200" : "text-muted-foreground",
              )}
            >
              <Icon className="size-5" />
              <span>{text.nav[item.labelKey as keyof typeof text.nav]}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
