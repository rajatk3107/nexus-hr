// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { usePendingNavigation } from '@/hooks/usePendingNavigation';

describe('usePendingNavigation', () => {
  it('is navigating only while the clicked target has not been reached', () => {
    const { result, rerender } = renderHook(({ pathname }) => usePendingNavigation(pathname), {
      initialProps: { pathname: '/org/1/dashboard' },
    });
    expect(result.current.isNavigating).toBe(false);

    act(() => result.current.start('/org/1/people'));
    expect(result.current.isNavigating).toBe(true);
    expect(result.current.pendingHref).toBe('/org/1/people');

    rerender({ pathname: '/org/1/people' });
    expect(result.current.isNavigating).toBe(false);
  });

  it('clears when the route changes somewhere else (Back button, redirect, untracked link)', () => {
    const { result, rerender } = renderHook(({ pathname }) => usePendingNavigation(pathname), {
      initialProps: { pathname: '/org/1/dashboard' },
    });
    act(() => result.current.start('/org/1/people'));
    rerender({ pathname: '/org/1/people' });

    // User presses Back
    rerender({ pathname: '/org/1/dashboard' });
    expect(result.current.isNavigating).toBe(false);
    expect(result.current.pendingHref).toBeNull();
  });

  it('ignores clicks on the current page', () => {
    const { result } = renderHook(() => usePendingNavigation('/org/1/dashboard'));
    act(() => result.current.start('/org/1/dashboard'));
    expect(result.current.isNavigating).toBe(false);
  });
});
