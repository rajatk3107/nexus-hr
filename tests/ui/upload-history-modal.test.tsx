// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Providers } from '@/components/Providers';
import { ApiClientError } from '@/lib/api-client';
import { UploadHistoryModal } from '@/components/modals/UploadHistoryModal';
import { SAMPLE_CSV } from '@/lib/imports/samples';
import type { ImportPreview } from '@/lib/services/import.service';

const apiFetch = vi.fn();
vi.mock('@/lib/api-client', async (orig) => ({
  ...(await orig<typeof import('@/lib/api-client')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));

function preview(over: Partial<ImportPreview> = {}): ImportPreview {
  return {
    kind: 'punches',
    totalRows: 4,
    errors: [],
    heldBack: [],
    conflicts: [],
    ready: { employeeDays: 2, rows: 4 },
    ...over,
  };
}

const conflicts3 = [1, 2, 3].map((i) => ({
  employeeCode: `APX-10${i}`,
  employeeName: `Person ${i}`,
  dateKey: '2026-12-10',
}));

function setup() {
  const onClose = vi.fn();
  const onImported = vi.fn();
  render(
    <Providers>
      <UploadHistoryModal open orgId="org1" onClose={onClose} onImported={onImported} />
    </Providers>
  );
  return { onClose, onImported };
}

async function chooseFile(csv = 'a,b\n1,2\n') {
  const input = screen.getByLabelText('CSV file') as HTMLInputElement;
  await userEvent.upload(input, new File([csv], 'h.csv', { type: 'text/csv' }));
}

beforeEach(() => apiFetch.mockReset());
afterEach(() => vi.unstubAllGlobals());

describe('UploadHistoryModal', () => {
  it('asks one conflict question and gates Save on the choice', async () => {
    const { onImported, onClose } = setup();
    apiFetch.mockResolvedValueOnce(preview({ conflicts: conflicts3 }));
    await chooseFile('csv-body');

    expect(
      await screen.findAllByText(
        '3 employee-days already have punches. What should happen to all of them?'
      )
    ).toHaveLength(1);
    const save = screen.getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(screen.getByLabelText('Skip all 3 — keep what\'s already saved')).not.toBeChecked();

    await userEvent.click(screen.getByLabelText('Replace all 3 with the file'));
    expect(save).toBeEnabled();

    apiFetch.mockResolvedValueOnce({
      preview: preview(),
      savedEmployeeDays: 2,
      savedRows: 4,
      skippedEmployeeDays: 0,
      replacedEmployeeDays: 3,
    });
    await userEvent.click(save);
    await waitFor(() => expect(onImported).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    expect(JSON.parse(apiFetch.mock.calls[1][1].body)).toEqual({
      csv: 'csv-body',
      mode: 'commit',
      conflictMode: 'replace',
    });
    expect(apiFetch.mock.calls[1][0]).toBe('/api/orgs/org1/imports/punches');
    expect(await screen.findByText('Saved 4 rows for 2 employee-days')).toBeInTheDocument();
  });

  it('re-runs the preview when commit reports a late conflict', async () => {
    setup();
    apiFetch.mockResolvedValueOnce(preview());
    await chooseFile('csv-body');
    apiFetch.mockRejectedValueOnce(
      new ApiClientError(409, 'Choose skip or replace', 'CONFLICT_CHOICE_REQUIRED')
    );
    apiFetch.mockResolvedValueOnce(preview({ conflicts: conflicts3 }));
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(3));
    expect(JSON.parse(apiFetch.mock.calls[2][1].body)).toEqual({
      csv: 'csv-body',
      mode: 'preview',
    });
    expect(
      await screen.findByText(
        '3 employee-days already have punches. What should happen to all of them?'
      )
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows no question without conflicts and enables Save', async () => {
    setup();
    apiFetch.mockResolvedValueOnce(preview());
    await chooseFile();
    expect(await screen.findByText('4 rows ready to save')).toBeInTheDocument();
    expect(screen.queryByText(/already have/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('uses revenue wording for revenue conflicts', async () => {
    setup();
    await userEvent.click(screen.getByLabelText('Revenue'));
    apiFetch.mockResolvedValueOnce(preview({ kind: 'revenue', conflicts: conflicts3 }));
    await chooseFile();
    expect(
      await screen.findByText(
        '3 employee-days already have revenue. What should happen to all of them?'
      )
    ).toBeInTheDocument();
  });

  it('downloads the revenue sample CSV', async () => {
    setup();
    let blob: Blob | null = null;
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (b: Blob) => ((blob = b), 'blob:x'),
        revokeObjectURL: () => {},
      })
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await userEvent.click(screen.getByLabelText('Revenue'));
    await userEvent.click(screen.getByRole('button', { name: 'Download sample CSV' }));
    expect(blob).not.toBeNull();
    const text = await new Promise<string>((res) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.readAsText(blob!);
    });
    expect(text).toBe(SAMPLE_CSV.revenue);
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it('lists row errors and held-back days', async () => {
    setup();
    apiFetch.mockResolvedValueOnce(
      preview({
        errors: [{ row: 7, message: 'Invalid time (use 24-hour HH:MM)' }],
        heldBack: [{ employeeCode: 'APX-102', dateKey: '2026-12-09' }],
        ready: { employeeDays: 0, rows: 0 },
      })
    );
    await chooseFile();
    expect(await screen.findByText('Row 7: Invalid time (use 24-hour HH:MM)')).toBeInTheDocument();
    expect(screen.getByText(/APX-102/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('keeps the chosen file in the input after preview', async () => {
    setup();
    apiFetch.mockResolvedValueOnce(preview());
    await chooseFile();
    await screen.findByText('4 rows ready to save');
    const input = screen.getByLabelText('CSV file') as HTMLInputElement;
    expect(input.files?.[0]?.name).toBe('h.csv');
  });

  it('shows the server message when preview fails', async () => {
    setup();
    apiFetch.mockRejectedValueOnce(new Error('File is too large'));
    await chooseFile();
    expect(await screen.findByRole('alert')).toHaveTextContent('File is too large');
  });

  it('resets preview and choice when the kind changes', async () => {
    setup();
    apiFetch.mockResolvedValueOnce(preview({ conflicts: conflicts3 }));
    await chooseFile();
    await userEvent.click(await screen.findByLabelText('Replace all 3 with the file'));
    await userEvent.click(screen.getByLabelText('Revenue'));
    expect(screen.queryByText(/already have/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('sends the commit request once even on rapid double clicks', async () => {
    setup();
    apiFetch.mockResolvedValueOnce(preview());
    await chooseFile();
    const save = await screen.findByRole('button', { name: 'Save' });
    await waitFor(() => expect(save).toBeEnabled());

    let resolve!: (v: unknown) => void;
    apiFetch.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    fireEvent.click(save);
    fireEvent.click(save);
    expect(screen.getByLabelText('Revenue')).toBeDisabled();
    expect(screen.getByLabelText('CSV file')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(apiFetch).toHaveBeenCalledTimes(2); // 1 preview + 1 commit
    await waitFor(() => expect(save).toBeDisabled());
    resolve({
      preview: preview(),
      savedEmployeeDays: 2,
      savedRows: 4,
      skippedEmployeeDays: 0,
      replacedEmployeeDays: 0,
    });
  });
});
