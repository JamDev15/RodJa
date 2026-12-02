"use client";
import { useCallback, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

// Pages visited in this tab since the app loaded. With more than one, "back"
// returns to the page the user was actually on; on a page opened directly
// (link, refresh, bookmark) it goes up one level instead of leaving the app.
let visits = 0;
let lastPath: string | null = null;

/** Back button behaviour shared by the owner and tenant top bars. */
export function useSmartBack(home: string, opts: { fallback?: string } = {}) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (pathname !== lastPath) {
      visits++;
      lastPath = pathname;
    }
  }, [pathname]);

  return useCallback(() => {
    if (visits > 1) {
      router.back();
      return;
    }
    if (opts.fallback) {
      router.push(opts.fallback);
      return;
    }
    const parent = pathname.split("/").slice(0, -1).join("/");
    router.push(parent && parent.startsWith(home) ? parent : home);
  }, [pathname, router, home, opts.fallback]);
}
