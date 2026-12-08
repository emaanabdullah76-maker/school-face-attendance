import React, { useCallback, useEffect, useState } from 'react';
import { useAttendance } from '../context/AttendanceContext';
import {
  approveAdminRequest,
  createStaffAccount,
  declineAdminRequest,
  deleteStaffAccount,
  extractErrorMessage,
  fetchAdminRequests,
  fetchStaffAccounts,
  regenerateStaffCredentials,
} from '../lib/authClient';
import {
  AdminAccessRequestSummary,
  AuthRole,
  GeneratedStaffCredentials,
  StaffAccountSummary,
} from '../types/attendance';

interface StaffAccessModalProps {
  open: boolean;
  onClose: () => void;
}

export const StaffAccessModal: React.FC<StaffAccessModalProps> = ({ open, onClose }) => {
  const { authToken, isPrimaryAdmin, refreshPendingAdminRequests } = useAttendance();

  const [accounts, setAccounts] = useState<StaffAccountSummary[]>([]);
  const [adminRequests, setAdminRequests] = useState<AdminAccessRequestSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [targetRole, setTargetRole] = useState<AuthRole>('staff');
  const [customMode, setCustomMode] = useState(false);
  const [customPassword, setCustomPassword] = useState('');
  const [customPin, setCustomPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestIssued, setLatestIssued] = useState<GeneratedStaffCredentials | null>(null);
  const [copiedIssued, setCopiedIssued] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [handlingRequestId, setHandlingRequestId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [accountsList, requestsList] = await Promise.all([
        fetchStaffAccounts(authToken),
        isPrimaryAdmin ? fetchAdminRequests(authToken) : Promise.resolve([]),
      ]);
      setAccounts(accountsList);
      setAdminRequests(requestsList);
      void refreshPendingAdminRequests();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load access accounts.'));
    } finally {
      setLoading(false);
    }
  }, [authToken, isPrimaryAdmin, refreshPendingAdminRequests]);

  useEffect(() => {
    if (open) {
      setLatestIssued(null);
      setConfirmRemoveId(null);
      setCopiedIssued(false);
      setTargetRole('staff');
      void loadData();
    }
  }, [open, loadData]);

  if (!open) return null;

  const effectiveRole: AuthRole = isPrimaryAdmin ? targetRole : 'staff';
  const minPasswordLength = effectiveRole === 'admin' ? 6 : 4;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    if (staffName.trim().length < 2) {
      setError('Enter a name (at least 2 characters).');
      return;
    }
    if (customMode) {
      if (customPassword.trim().length < minPasswordLength) {
        setError(
          `${effectiveRole === 'admin' ? 'Admin' : 'Member'} password must be at least ${minPasswordLength} characters.`,
        );
        return;
      }
      if (!/^\d{4}$/.test(customPin.trim())) {
        setError('Custom PIN must be exactly 4 digits.');
        return;
      }
    }

    setError(null);
    setSubmitting(true);
    try {
      const issued = await createStaffAccount(authToken, {
        name: staffName.trim(),
        role: effectiveRole,
        ...(customMode
          ? { customPassword: customPassword.trim(), customPin: customPin.trim() }
          : {}),
      });
      setLatestIssued(issued);
      setCopiedIssued(false);
      setStaffName('');
      setCustomPassword('');
      setCustomPin('');
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to generate credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveRequest = async (requestId: string) => {
    if (!authToken || !isPrimaryAdmin) return;
    setError(null);
    setHandlingRequestId(requestId);
    try {
      await approveAdminRequest(authToken, requestId);
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to approve Admin request.'));
    } finally {
      setHandlingRequestId(null);
    }
  };

  const handleDeclineRequest = async (requestId: string) => {
    if (!authToken || !isPrimaryAdmin) return;
    setError(null);
    setHandlingRequestId(requestId);
    try {
      await declineAdminRequest(authToken, requestId);
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to decline Admin request.'));
    } finally {
      setHandlingRequestId(null);
    }
  };

  const handleRegenerate = async (accountId: string) => {
    if (!authToken || regeneratingId === accountId) return;
    setError(null);
    setRegeneratingId(accountId);
    try {
      const issued = await regenerateStaffCredentials(authToken, accountId);
      setLatestIssued(issued);
      setCopiedIssued(false);
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to regenerate credentials.'));
    } finally {
      setRegeneratingId((curr) => (curr === accountId ? null : curr));
    }
  };

  const handleDelete = async (accountId: string) => {
    if (!authToken || deletingId === accountId) return;
    setError(null);
    setDeletingId(accountId);
    try {
      await deleteStaffAccount(authToken, accountId);
      setConfirmRemoveId(null);
      if (latestIssued?.account.id === accountId) {
        setLatestIssued(null);
      }
      await loadData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to revoke account.'));
    } finally {
      setDeletingId((curr) => (curr === accountId ? null : curr));
    }
  };

  const handleCopyCredentials = async () => {
    if (!latestIssued) return;
    const isAdminIssued = latestIssued.account.role === 'admin';
    const text = `Emaan Attendance sys ${isAdminIssued ? 'Admin' : 'Member'} Access (${latestIssued.account.name})\nSign In Tab: ${isAdminIssued ? 'Login as Admin' : 'Login as Member'}\nPassword: ${latestIssued.credentials.password}\nPIN: ${latestIssued.credentials.pin}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIssued(true);
      window.setTimeout(() => setCopiedIssued(false), 2000);
    } catch {
      setCopiedIssued(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-access-title"
    >
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-slate-200/90 shadow-xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="staff-access-title" className="font-title text-xl font-bold text-slate-950">
              Members &amp; Access Keys
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:scale-[0.97] inline-flex items-center justify-center shadow-xs transition-all shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 font-body text-xs sm:text-sm"
          >
            {error}
          </div>
        )}

        {/* Primary Admin Only: Pending Admin Account Requests (if any) */}
        {isPrimaryAdmin && adminRequests.length > 0 && (
          <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-label text-xs font-bold text-amber-950">
                <span className="material-symbols-outlined text-[16px] text-amber-700" aria-hidden="true">
                  notification_important
                </span>
                <span>Pending Admin Requests ({adminRequests.length})</span>
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {adminRequests.map((req) => {
                const busy = handlingRequestId === req.id;
                return (
                  <div
                    key={req.id}
                    className="rounded-xl bg-white border border-amber-200/90 px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-body text-sm font-semibold text-slate-900 truncate">
                        {req.name}
                      </span>
                      {req.note && (
                        <span className="font-label text-[11px] text-slate-500 truncate">
                          {req.note}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleApproveRequest(req.id)}
                        className="rounded-md border border-emerald-700/80 bg-emerald-600 text-white px-2.5 h-7 font-label text-[11px] font-semibold hover:bg-emerald-700 active:scale-[0.97] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition-all disabled:opacity-60"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeclineRequest(req.id)}
                        className="rounded-md bg-white border border-slate-200 text-slate-700 px-2.5 h-7 font-label text-[11px] font-semibold hover:bg-slate-50 active:scale-[0.97] shadow-[0_1px_1px_rgba(15,23,42,0.04)] transition-all disabled:opacity-60"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Newly Generated Credentials Box */}
        {latestIssued && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-xs font-bold text-emerald-900">
                {latestIssued.account.role === 'admin' ? 'Admin' : 'Member'} Credentials ·{' '}
                {latestIssued.account.name}
              </span>
              <button
                type="button"
                onClick={handleCopyCredentials}
                className="inline-flex items-center gap-1 rounded-md bg-white border border-emerald-300 text-emerald-800 px-2 h-6 font-label text-[11px] font-semibold hover:bg-emerald-100/70 active:scale-[0.97] shadow-[0_1px_1px_rgba(15,23,42,0.04)] transition-all"
              >
                <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                  {copiedIssued ? 'check' : 'content_copy'}
                </span>
                <span>{copiedIssued ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-white border border-emerald-200/80 px-3 py-2">
                <span className="block font-label text-[10px] uppercase tracking-wider text-slate-500">
                  {latestIssued.account.role === 'admin' ? 'Admin Password' : 'Member Password'}
                </span>
                <span className="font-mono text-sm font-bold text-slate-950 select-all">
                  {latestIssued.credentials.password}
                </span>
              </div>
              <div className="rounded-xl bg-white border border-emerald-200/80 px-3 py-2">
                <span className="block font-label text-[10px] uppercase tracking-wider text-slate-500">
                  4-Digit PIN
                </span>
                <span className="font-mono text-sm font-bold text-slate-950 tabular-nums select-all">
                  {latestIssued.credentials.pin}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Create Account Credentials Form */}
        <form
          onSubmit={handleGenerate}
          className="rounded-2xl bg-slate-50/80 border border-slate-200/80 p-3.5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-label text-xs font-bold text-slate-800">
              {isPrimaryAdmin ? 'Create Account Credentials' : 'Create Member Credentials'}
            </span>
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/80 border border-slate-200/90">
              <button
                type="button"
                onClick={() => setCustomMode(false)}
                className={`rounded-md px-2.5 h-6 font-label text-[11px] font-semibold transition-all ${
                  !customMode
                    ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Auto-Generate
              </button>
              <button
                type="button"
                onClick={() => setCustomMode(true)}
                className={`rounded-md px-2.5 h-6 font-label text-[11px] font-semibold transition-all ${
                  customMode
                    ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Custom
              </button>
            </div>
          </div>

          {isPrimaryAdmin && (
            <div
              role="radiogroup"
              aria-label="Account role"
              className="grid grid-cols-2 items-center p-0.5 rounded-lg bg-slate-200/75 border border-slate-200/90 gap-0.5"
            >
              <button
                type="button"
                role="radio"
                aria-checked={targetRole === 'staff'}
                onClick={() => setTargetRole('staff')}
                className={`rounded-md h-7 font-label text-xs font-semibold transition-all ${
                  targetRole === 'staff'
                    ? 'bg-white text-slate-950 shadow-[0_1px_2px_rgba(15,23,42,0.08)]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Member (Teacher)
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={targetRole === 'admin'}
                onClick={() => setTargetRole('admin')}
                className={`rounded-md h-8 font-label text-xs font-semibold transition-all ${
                  targetRole === 'admin'
                    ? 'bg-white text-blue-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Admin
              </button>
            </div>
          )}

          <input
            type="text"
            value={staffName}
            onChange={(e) => setStaffName(e.target.value)}
            placeholder={effectiveRole === 'admin' ? 'Admin name' : 'Member / Teacher name'}
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-body text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[42px]"
          />

          {customMode && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={customPassword}
                onChange={(e) => setCustomPassword(e.target.value)}
                placeholder={`Password (min ${minPasswordLength})`}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-body text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[40px]"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={customPin}
                onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="4-digit PIN"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 min-h-[40px] tabular-nums"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-blue-700/80 bg-blue-600 text-white px-4 h-10 font-label text-sm font-semibold tracking-tight shadow-xs hover:bg-blue-700 active:scale-[0.98] transition-all disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              vpn_key
            </span>
            <span>
              {submitting
                ? 'Generating...'
                : effectiveRole === 'admin'
                  ? 'Generate Admin Key'
                  : 'Generate Member Key'}
            </span>
          </button>
        </form>

        {/* Active Accounts List */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between px-1">
            <span className="font-label text-xs font-bold text-slate-700">
              Active Accounts
            </span>
            <span className="font-label text-[11px] text-slate-500 tabular-nums">
              {accounts.length} total
            </span>
          </div>

          {loading && accounts.length === 0 ? (
            <div className="h-14 rounded-2xl bg-slate-100 animate-pulse" />
          ) : (
            <div className="flex flex-col gap-2">
              {accounts.map((acc) => {
                const isAccountAdmin = acc.role === 'admin';
                const isFirstAdmin = Boolean(acc.isPrimaryAdmin);
                const canManage = !isFirstAdmin && (!isAccountAdmin || isPrimaryAdmin);
                const confirming = confirmRemoveId === acc.id;

                return (
                  <div
                    key={acc.id}
                    className="rounded-2xl bg-white border border-slate-200/90 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="font-body text-sm font-semibold text-slate-900 truncate">
                        {acc.name}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-label text-[10px] font-semibold ${
                          isFirstAdmin
                            ? 'bg-blue-600 text-white'
                            : isAccountAdmin
                              ? 'bg-blue-100 text-blue-800'
                              : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isFirstAdmin ? 'Primary Admin' : isAccountAdmin ? 'Admin' : 'Member'}
                      </span>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingId === acc.id}
                              onClick={() => handleDelete(acc.id)}
                              className="rounded-md border border-red-700/80 bg-red-600 text-white px-2.5 h-7 font-label text-[11px] font-semibold hover:bg-red-700 active:scale-[0.97] disabled:opacity-60 transition-all"
                            >
                              {deletingId === acc.id ? 'Removing...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === acc.id}
                              onClick={() => setConfirmRemoveId(null)}
                              className="rounded-md border border-slate-200 bg-white text-slate-700 px-2.5 h-7 font-label text-[11px] font-semibold hover:bg-slate-50 active:scale-[0.97] disabled:opacity-60 transition-all"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={regeneratingId === acc.id}
                              onClick={() => handleRegenerate(acc.id)}
                              title="Generate new Password & PIN"
                              className="inline-flex items-center gap-1 rounded-md bg-white border border-slate-200 text-slate-700 px-2 h-7 font-label text-[11px] font-semibold hover:bg-slate-50 active:scale-[0.97] shadow-[0_1px_1px_rgba(15,23,42,0.04)] disabled:opacity-60 transition-all"
                            >
                              <span
                                className={`material-symbols-outlined text-[13px] ${
                                  regeneratingId === acc.id ? 'animate-spin' : ''
                                }`}
                                aria-hidden="true"
                              >
                                refresh
                              </span>
                              <span>{regeneratingId === acc.id ? 'Updating...' : 'New PIN'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(acc.id)}
                              aria-label={`Revoke ${acc.name}`}
                              className="w-7 h-7 rounded-md bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 active:scale-[0.97] inline-flex items-center justify-center shadow-[0_1px_1px_rgba(15,23,42,0.04)] transition-all"
                            >
                              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                delete
                              </span>
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
