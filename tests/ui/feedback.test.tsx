// @vitest-environment jsdom
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryErrorState } from '@/components/ui/QueryErrorState';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

describe('QueryErrorState', () => {
  it('shows the error message as an alert and retries on click', async () => {
    const onRetry = vi.fn();
    render(
      <QueryErrorState
        title="Could not load employees"
        error={new Error('Network unreachable')}
        onRetry={onRetry}
      />
    );
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Could not load employees');
    expect(alert).toHaveTextContent('Network unreachable');
    await userEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('ConfirmDialog', () => {
  it('only runs the action after explicit confirmation', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Remove Sneha?"
        description="They will lose access to Apex Tech."
        confirmLabel="Remove Member"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );
    expect(screen.getByRole('alertdialog', { name: 'Remove Sneha?' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Remove Member' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('focuses Cancel first so Enter never confirms a destructive action by accident', () => {
    render(
      <ConfirmDialog
        open
        title="Discard changes?"
        confirmLabel="Discard"
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });
});
