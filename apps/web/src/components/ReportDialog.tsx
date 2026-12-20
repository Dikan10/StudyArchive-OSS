'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle, WarningCircle } from '@/components/icons';
import { ApiError, clientApi, errorMessage } from '@/lib/api';
import { getAnonId } from '@/lib/anon';
import { REPORT_REASONS, type ReportReason } from '@/lib/types';
import { Dialog } from './Dialog';

const MAX = 500;

export function ReportDialog({ resourceId, open, onClose }: { resourceId: string; open: boolean; onClose: () => void }) {
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [description, setDescription] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const firstRadio = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) { setReason(''); setDescription(''); setState('idle'); setError(null); setReasonError(null); }
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) {
      setReasonError('Choose a reason for your report.');
      firstRadio.current?.focus();
      return;
    }
    setReasonError(null);
    setError(null);
    setState('sending');
    try {
      const anon = getAnonId();
      await clientApi(`/resources/${resourceId}/reports`, {
        method: 'POST',
        body: { reason, description: description.trim() || undefined },
        headers: anon ? { 'X-Anon-Id': anon } : undefined,
      });
      setState('sent');
    } catch (err) {
      setState('idle');
      setError(
        err instanceof ApiError && err.code === 'already_reported'
          ? 'You have already reported this resource. We have your report.'
          : errorMessage(err),
      );
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={state === 'sent' ? 'Report received' : 'Report this resource'}
      description={state === 'sent' ? undefined : 'Tell us what is wrong so an administrator can check it. You do not need an account.'}
    >
      {state === 'sent' ? (
        <div className="grid gap-5">
          <p className="flex items-start gap-3">
            <CheckCircle size={24} weight="fill" aria-hidden="true" className="mt-0.5 flex-none text-ink" />
            <span role="status">Thank you. Your report is saved and administrators can review it.</span>
          </p>
          <div className="flex justify-end"><button type="button" className="btn btn-primary" onClick={onClose}>Done</button></div>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="grid gap-5">
          <fieldset className="grid gap-2" aria-describedby={reasonError ? 'report-reason-error' : undefined}>
            <legend className="field-label mb-1">Reason<span className="required-mark" aria-hidden="true">*</span><span className="visually-hidden"> (required)</span></legend>
            {REPORT_REASONS.map((r, i) => (
              <label key={r.value} className="choice">
                <input
                  ref={i === 0 ? firstRadio : undefined}
                  type="radio"
                  name="reason"
                  value={r.value}
                  checked={reason === r.value}
                  onChange={() => { setReason(r.value); setReasonError(null); }}
                />
                <span className="choice-mark" aria-hidden="true" />
                <span>{r.label}</span>
              </label>
            ))}
            {reasonError && (
              <p id="report-reason-error" className="field-error" role="alert"><WarningCircle size={18} aria-hidden="true" className="mt-0.5 flex-none" />{reasonError}</p>
            )}
          </fieldset>

          <div className="field">
            <label htmlFor="report-description" className="field-label">Details <span className="font-normal text-ink-2">(optional)</span></label>
            <textarea
              id="report-description"
              className="textarea"
              maxLength={MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              aria-describedby="report-description-hint"
            />
            <p id="report-description-hint" className="field-hint tabular">{description.length} of {MAX} characters</p>
          </div>

          {error && (
            <p role="alert" className="notice notice-danger"><WarningCircle size={20} aria-hidden="true" className="mt-0.5 flex-none" />{error}</p>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={state === 'sending'} aria-busy={state === 'sending'}>
              {state === 'sending' && <span className="spinner" aria-hidden="true" />}
              Send report
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
