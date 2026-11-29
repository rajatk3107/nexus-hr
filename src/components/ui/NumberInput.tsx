'use client';

import React, { useState } from 'react';

type NativeProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'
>;

/**
 * Numeric input that keeps the user's in-progress text (so the field can be
 * cleared and retyped) and only reports valid numbers. Empty or out-of-range
 * input is restored/clamped when the field loses focus.
 */
export function NumberInput({
  value,
  onValueChange,
  min,
  max,
  onBlur,
  ...rest
}: NativeProps & {
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const [draft, setDraft] = useState(() => String(value));
  const [syncedValue, setSyncedValue] = useState(value);

  // Parent changed the value (e.g. reset): show it. React's recommended
  // "adjust state while rendering" pattern, no effect needed.
  if (value !== syncedValue) {
    setSyncedValue(value);
    if (Number(draft) !== value) setDraft(String(value));
  }

  function clamp(n: number) {
    let next = n;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    return next;
  }

  return (
    <input
      {...rest}
      type="number"
      inputMode={rest.inputMode ?? 'decimal'}
      min={min}
      max={max}
      value={draft}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        const n = Number(text);
        if (text.trim() !== '' && Number.isFinite(n)) {
          setSyncedValue(n);
          onValueChange(n);
        }
      }}
      onBlur={(e) => {
        const n = Number(draft);
        const next = draft.trim() !== '' && Number.isFinite(n) ? clamp(n) : value;
        setDraft(String(next));
        setSyncedValue(next);
        if (next !== value) onValueChange(next);
        onBlur?.(e);
      }}
    />
  );
}
