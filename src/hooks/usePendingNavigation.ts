'use client';

import { useCallback, useState } from 'react';

/**
 * Tracks an in-app navigation started by a click so the shell can show a
 * progress state. The pending state belongs to the page it was started
 * from: as soon as the pathname changes, for any reason (target reached,
 * Back button, redirect, an untracked link), it's no longer pending. That
 * means the UI can't get stuck on a skeleton.
 */
export function usePendingNavigation(pathname: string) {
  const [pending, setPending] = useState<{ href: string; from: string } | null>(
    null
  );
  const [seenPathname, setSeenPathname] = useState(pathname);

  // Any route change ends the pending navigation ("adjust state while
  // rendering", so no effect and no stale frame).
  if (pathname !== seenPathname) {
    setSeenPathname(pathname);
    if (pending) setPending(null);
  }

  const isNavigating = pending !== null && pending.from === pathname;

  const start = useCallback(
    (href: string) => {
      if (href === pathname) return;
      setPending({ href, from: pathname });
    },
    [pathname]
  );

  return {
    isNavigating,
    pendingHref: isNavigating ? pending.href : null,
    start,
  };
}
