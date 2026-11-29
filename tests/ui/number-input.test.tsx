// @vitest-environment jsdom
import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NumberInput } from '@/components/ui/NumberInput';

function Harness({ initial = 8, min = 1, max = 24 }: { initial?: number; min?: number; max?: number }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <label htmlFor="hours">Daily hours</label>
      <NumberInput id="hours" value={value} onValueChange={setValue} min={min} max={max} />
      <output data-testid="committed">{value}</output>
      <button type="button" onClick={() => setValue(4)}>
        Reset to 4
      </button>
    </>
  );
}

describe('NumberInput', () => {
  it('lets the user clear the field and type a new value without snapping back', async () => {
    render(<Harness />);
    const input = screen.getByLabelText('Daily hours');
    await userEvent.clear(input);
    expect(input).toHaveValue(null);
    await userEvent.type(input, '6');
    expect(input).toHaveValue(6);
    expect(screen.getByTestId('committed')).toHaveTextContent('6');
  });

  it('restores the last valid value when left empty', async () => {
    render(<Harness />);
    const input = screen.getByLabelText('Daily hours');
    await userEvent.clear(input);
    await userEvent.tab();
    expect(input).toHaveValue(8);
    expect(screen.getByTestId('committed')).toHaveTextContent('8');
  });

  it('clamps out-of-range values to the allowed range on blur', async () => {
    render(<Harness />);
    const input = screen.getByLabelText('Daily hours');
    await userEvent.clear(input);
    await userEvent.type(input, '86');
    await userEvent.tab();
    expect(input).toHaveValue(24);
    expect(screen.getByTestId('committed')).toHaveTextContent('24');
  });

  it('reflects value changes made by the parent', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Reset to 4'));
    expect(screen.getByLabelText('Daily hours')).toHaveValue(4);
  });
});
