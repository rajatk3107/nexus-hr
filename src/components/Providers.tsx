'use client';

import React, { createContext, useCallback, useContext, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

interface ToastItem {
  id: number;
  message: string;
  variant: 'success' | 'error';
}

interface ToastContextValue {
  showToast: (message: string, variant?: 'success' | 'error') => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            retry: 1,
          },
        },
      })
  );

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback(
    (message: string, variant: 'success' | 'error' = 'success') => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, message, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastContext.Provider value={{ showToast }}>
        {children}
        {/* Toast Container */}
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-[80] flex flex-col gap-2 pointer-events-none max-w-[92vw]"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.variant === 'error' ? 'alert' : undefined}
              className="pointer-events-auto bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-2xl shadow-lg flex items-center gap-2 border border-slate-700"
            >
              {t.variant === 'error' ? (
                <AlertCircle aria-hidden="true" className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span className="break-words">{t.message}</span>
              <button
                type="button"
                onClick={() =>
                  setToasts((prev) => prev.filter((x) => x.id !== t.id))
                }
                className="text-slate-400 hover:text-white ml-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label="Dismiss notification"
              >
                <X aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </ToastContext.Provider>
    </QueryClientProvider>
  );
}
