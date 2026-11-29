// @vitest-environment jsdom
import React, { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Modal } from '@/components/ui/BadgesAndModal';

function Harness({
  onClose = () => {},
  closeOnBackdrop,
}: {
  onClose?: () => void;
  closeOnBackdrop?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <Modal
        open={open}
        labelledBy="test-title"
        closeOnBackdrop={closeOnBackdrop}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
      >
        <h2 id="test-title">Edit thing</h2>
        <button type="button">First</button>
        <button type="button">Last</button>
      </Modal>
    </>
  );
}

describe('Modal', () => {
  it('is announced as a labelled modal dialog', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Open'));
    const dialog = screen.getByRole('dialog', { name: 'Edit thing' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
  });

  it('closes on Escape', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByText('Open'));
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('moves focus into the dialog and traps Tab inside it', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Open'));
    const dialog = screen.getByRole('dialog');
    expect(dialog.contains(document.activeElement)).toBe(true);

    screen.getByText('Last').focus();
    await userEvent.tab();
    expect(screen.getByText('First')).toHaveFocus();

    await userEvent.tab({ shift: true });
    expect(screen.getByText('Last')).toHaveFocus();
  });

  it('restores focus to the opener when closed', async () => {
    render(<Harness />);
    const opener = screen.getByText('Open');
    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');
    expect(opener).toHaveFocus();
  });

  it('locks page scroll while open', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText('Open'));
    expect(document.body.style.overflow).toBe('hidden');
    await userEvent.keyboard('{Escape}');
    expect(document.body.style.overflow).toBe('');
  });

  it('ignores backdrop clicks when closeOnBackdrop is false', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} closeOnBackdrop={false} />);
    await userEvent.click(screen.getByText('Open'));
    await userEvent.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on backdrop click by default', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    await userEvent.click(screen.getByText('Open'));
    await userEvent.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Nested modals', () => {
  it('Escape in an inner dialog closes only the inner one', async () => {
    const outerClose = vi.fn();
    function Nested() {
      const [inner, setInner] = useState(true);
      return (
        <Modal open ariaLabel="Outer" onClose={outerClose}>
          <button type="button">Outer action</button>
          <Modal open={inner} ariaLabel="Inner" onClose={() => setInner(false)}>
            <button type="button">Inner action</button>
          </Modal>
        </Modal>
      );
    }
    render(<Nested />);
    expect(screen.getByRole('dialog', { name: 'Inner' })).toBeInTheDocument();
    screen.getByText('Inner action').focus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Inner' })).not.toBeInTheDocument();
    expect(outerClose).not.toHaveBeenCalled();
  });
});
