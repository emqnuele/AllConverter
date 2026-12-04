import { useEffect, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  window.addEventListener("popstate", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("popstate", fn);
  };
};

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  if (path === location.pathname) return;
  history[opts.replace ? "replaceState" : "pushState"](null, "", path);
  listeners.forEach((fn) => fn());
  if (!opts.replace) window.scrollTo({ top: 0 });
}

/** Current pathname; the server snapshot keeps prerendered markup and hydration in agreement. */
export function usePath(serverPath = "/"): string {
  return useSyncExternalStore(subscribe, () => location.pathname, () => serverPath);
}

/** Old links used #pdf before the tools had their own page. */
export function useLegacyHashRedirect() {
  useEffect(() => {
    if (location.hash === "#pdf") navigate("/pdf", { replace: true });
  }, []);
}

export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    // let the browser handle new tabs, downloads and modified clicks
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(href);
  };
  return <a href={href} onClick={handle} {...rest} />;
}

const useHydratedSubscribe = () => () => {};

/** False during prerender and hydration, true afterwards: for content that only exists in this browser. */
export function useHydrated(): boolean {
  return useSyncExternalStore(useHydratedSubscribe, () => true, () => false);
}
