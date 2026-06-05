"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { TopNav } from "@/components/top-nav";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const normalizedPathname = pathname.replace(/\/+$/, "") || "/";
  const isLogin = normalizedPathname === "/login";
  const isImageWorkbench = normalizedPathname === "/image";

  return (
    <main
      className={cn(
        "min-h-dvh overflow-x-hidden bg-background text-foreground",
        isLogin
          ? "px-0 pb-0"
          : isImageWorkbench
            ? "px-3 pb-24 sm:px-5 lg:px-0 lg:pb-0 lg:pl-64"
            : "px-3 pb-24 sm:px-5 lg:pb-5 lg:pl-64 lg:pr-5",
      )}
    >
      <div
        className={cn(
          "box-border min-h-dvh pt-[env(safe-area-inset-top)]",
          isLogin
            ? "w-full"
            : isImageWorkbench
              ? "flex w-full min-w-0 max-w-none flex-col gap-4 lg:gap-0 lg:pt-0"
              : "mx-auto flex max-w-[1500px] flex-col gap-4 lg:gap-5 lg:pt-5",
        )}
      >
        <TopNav />
        {children}
      </div>
    </main>
  );
}
