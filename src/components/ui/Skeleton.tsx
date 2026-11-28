'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export function ShimmerBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('skeleton-shimmer rounded-xl', className)}
    />
  );
}

export function PageShimmerSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading page">
      {/* Top Banner Skeleton */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1">
          <ShimmerBlock className="w-10 h-10 rounded-xl shrink-0" />
          <div className="space-y-2 flex-1 max-w-md">
            <ShimmerBlock className="h-4 w-56 rounded-md" />
            <ShimmerBlock className="h-3 w-72 max-w-full rounded-md" />
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <ShimmerBlock className="h-9 w-28 rounded-xl" />
          <ShimmerBlock className="h-9 w-28 rounded-xl" />
        </div>
      </div>

      {/* 4 KPI Cards Skeleton */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((n) => (
          <div
            key={n}
            className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5"
          >
            <ShimmerBlock className="h-3 w-24 rounded-md" />
            <ShimmerBlock className="h-7 w-16 rounded-md" />
            <ShimmerBlock className="h-2.5 w-28 rounded-md" />
          </div>
        ))}
      </div>

      {/* Content Cards Skeleton */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <ShimmerBlock className="h-4 w-44 rounded-md" />
          <ShimmerBlock className="h-4 w-20 rounded-md" />
        </div>
        {[1, 2, 3, 4].map((row) => (
          <div
            key={row}
            className="p-3 rounded-xl border border-slate-100 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <ShimmerBlock className="w-9 h-9 rounded-full shrink-0" />
              <div className="space-y-2 flex-1">
                <ShimmerBlock className="h-3.5 w-40 rounded-md" />
                <ShimmerBlock className="h-2.5 w-56 max-w-full rounded-md" />
              </div>
            </div>
            <ShimmerBlock className="h-7 w-20 rounded-lg shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
