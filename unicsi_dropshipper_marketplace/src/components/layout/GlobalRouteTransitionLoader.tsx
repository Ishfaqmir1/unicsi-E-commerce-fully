"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { UnicsiLoader } from "@/components/partner/unicsi-loader";
import {
  beginGlobalLoad,
  endGlobalLoad,
  type GlobalLoaderState,
  subscribeGlobalLoader,
} from "@/lib/global-loader";

const MIN_VISIBLE_MS = 90;
const MAX_VISIBLE_MS = 4000;
const ROUTE_SHOW_DELAY_MS = 80;

function normalizePath(pathname: string, search: string) {
  return `${pathname}${search}`;
}

function isInternalNavHref(href: string) {
  if (!href) return false;
  if (href.startsWith("#")) return false;
  if (href.startsWith("mailto:") || href.startsWith("tel:")) return false;
  return true;
}

export function GlobalRouteTransitionLoader() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = useMemo(() => {
    const qs = searchParams?.toString() ?? "";
    return qs ? `?${qs}` : "";
  }, [searchParams]);

  const [loaderState, setLoaderState] = useState<GlobalLoaderState>({
    routePending: 0,
    apiPending: 0,
    totalPending: 0,
    active: false,
  });
  const routeActiveRef = useRef(false);
  const routeVisibleRef = useRef(false);
  const startedAtRef = useRef(0);
  const forceHideTimer = useRef<number | null>(null);
  const revealTimer = useRef<number | null>(null);
  const showDelayTimer = useRef<number | null>(null);
  const currentUrlRef = useRef(normalizePath(pathname, search));
  const isMarketplaceRoute = pathname.startsWith("/marketplace");

  const clearTimers = () => {
    if (showDelayTimer.current) {
      window.clearTimeout(showDelayTimer.current);
      showDelayTimer.current = null;
    }
    if (forceHideTimer.current) {
      window.clearTimeout(forceHideTimer.current);
      forceHideTimer.current = null;
    }
    if (revealTimer.current) {
      window.clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
  };

  const hideLoader = useCallback(() => {
    clearTimers();
    if (!routeActiveRef.current) return;
    routeActiveRef.current = false;
    if (routeVisibleRef.current) {
      routeVisibleRef.current = false;
      endGlobalLoad("route");
    }
  }, []);

  const showLoader = useCallback(() => {
    if (routeActiveRef.current) return;
    clearTimers();
    routeActiveRef.current = true;
    showDelayTimer.current = window.setTimeout(() => {
      if (!routeActiveRef.current || routeVisibleRef.current) return;
      routeVisibleRef.current = true;
      startedAtRef.current = Date.now();
      beginGlobalLoad("route");
      forceHideTimer.current = window.setTimeout(() => {
        hideLoader();
      }, MAX_VISIBLE_MS);
    }, ROUTE_SHOW_DELAY_MS);
  }, [hideLoader]);

  useEffect(() => {
    const next = normalizePath(pathname, search);
    const previous = currentUrlRef.current;
    currentUrlRef.current = next;

    if (!routeActiveRef.current || next === previous) return;

    if (!routeVisibleRef.current) {
      hideLoader();
      return;
    }

    const elapsed = Date.now() - startedAtRef.current;
    const minVisibleMs = isMarketplaceRoute ? 40 : MIN_VISIBLE_MS;
    const wait = Math.max(minVisibleMs - elapsed, 0);
    revealTimer.current = window.setTimeout(() => {
      hideLoader();
    }, wait);
  }, [pathname, search, hideLoader, isMarketplaceRoute]);

  useEffect(() => {
    return subscribeGlobalLoader((state) => setLoaderState(state));
  }, []);

  useEffect(() => {
    const onClickCapture = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const href = anchor.getAttribute("href") ?? "";
      if (!isInternalNavHref(href)) return;

      try {
        const nextUrl = new URL(href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;

        const next = normalizePath(nextUrl.pathname, nextUrl.search);
        const current = normalizePath(window.location.pathname, window.location.search);
        if (next === current) return;

        showLoader();
      } catch {
        // no-op
      }
    };

    const onPopState = () => {
      showLoader();
    };

    const originalPushState = window.history.pushState.bind(window.history);
    const originalReplaceState = window.history.replaceState.bind(window.history);
    const shouldTriggerForHistoryUrl = (url: string) => {
      if (!isInternalNavHref(url)) return false;
      try {
        const nextUrl = new URL(url, window.location.href);
        if (nextUrl.origin !== window.location.origin) return false;

        const next = normalizePath(nextUrl.pathname, nextUrl.search);
        const current = normalizePath(
          window.location.pathname,
          window.location.search,
        );
        return next !== current;
      } catch {
        return false;
      }
    };

    window.history.pushState = function patchedPushState(data, unused, url) {
      if (typeof url === "string" && shouldTriggerForHistoryUrl(url)) {
        showLoader();
      }
      return originalPushState(data, unused, url);
    };

    window.history.replaceState = function patchedReplaceState(data, unused, url) {
      if (typeof url === "string" && shouldTriggerForHistoryUrl(url)) {
        showLoader();
      }
      return originalReplaceState(data, unused, url);
    };

    document.addEventListener("click", onClickCapture, true);
    window.addEventListener("popstate", onPopState);

    return () => {
      document.removeEventListener("click", onClickCapture, true);
      window.removeEventListener("popstate", onPopState);
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
      clearTimers();
      if (routeActiveRef.current) {
        routeActiveRef.current = false;
        if (routeVisibleRef.current) {
          routeVisibleRef.current = false;
          endGlobalLoad("route");
        }
      }
    };
  }, [showLoader]);

  if (!loaderState.active) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/20 backdrop-blur-[1px]">
      <UnicsiLoader size={96} fitContainer />
    </div>
  );
}
