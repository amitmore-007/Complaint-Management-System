import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Users, Clock, Coffee, LogIn, LogOut, UserX, CalendarX, Play, RefreshCw, Download, Loader2, BadgeCheck, Check, X, Inbox, CalendarDays, PartyPopper, Timer } from 'lucide-react';
import dayjs from 'dayjs';
import writeXlsxFile from 'write-excel-file/browser';
import toast from 'react-hot-toast';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { MenuItem, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import DashboardLayout from '../../components/layout/DashboardLayout';
import { useTheme } from '../../context/ThemeContext';
import { useAllAttendance, useAttendanceSummary, useAttendanceRequests, useReviewRequest, useOvertimeRequests, useReviewOvertime } from '../../hooks/useAttendance';
import useAuthStore from '../../store/authStore';
import HolidayCalendarDialog from './components/HolidayCalendarDialog';

// â”€â”€ helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const toShort = (totalSeconds = 0) => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
};

const fmtTime = (date) =>
  date ? new Date(date).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—';

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const initials = (name = '') =>
  name.split(' ').slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('');

// â”€â”€ role config â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const ROLE_CFG = {
  admin:      { bg: 'bg-purple-100 text-purple-700', avatar: 'bg-gradient-to-br from-purple-500 to-indigo-600', label: 'Admin' },
  technician: { bg: 'bg-blue-100 text-blue-700',     avatar: 'bg-gradient-to-br from-blue-500 to-cyan-600',    label: 'Technician' },
  client:     { bg: 'bg-teal-100 text-teal-700',     avatar: 'bg-gradient-to-br from-teal-500 to-green-500',   label: 'Client' },
};
const defaultRole = { bg: 'bg-gray-100 text-gray-600', avatar: 'bg-gradient-to-br from-gray-400 to-gray-600', label: '—' };

// â”€â”€ status badge â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const StatusBadge = ({ status }) => {
  if (status === 'working')
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />Working
      </span>
    );
  if (status === 'on_break')
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />On Break
      </span>
    );
  if (status === 'absent')
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500" />Absent
      </span>
    );
  if (status === 'pending')
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />Pending Approval
      </span>
    );
  if (status === 'present')
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-700">
        <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />Present (Approved)
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-gray-100 text-gray-500">
      <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />Checked Out
    </span>
  );
};

// â”€â”€ live work-time cell â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const LiveWorkTime = ({ totalWorkSeconds, currentSessionStart, isWorking }) => {
  const [display, setDisplay] = useState(totalWorkSeconds);

  useEffect(() => {
    if (!isWorking || !currentSessionStart) { setDisplay(totalWorkSeconds); return; }
    const tick = () => {
      const elapsed = Math.floor((Date.now() - new Date(currentSessionStart).getTime()) / 1000);
      setDisplay(totalWorkSeconds + elapsed);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [totalWorkSeconds, currentSessionStart, isWorking]);

  return (
    <span className={`font-mono text-sm font-semibold tabular-nums ${isWorking ? 'text-green-500' : ''}`}>
      {toShort(display)}
    </span>
  );
};

// â”€â”€ main component â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// Present on a holiday / weekly off: a normal day, just labelled.
const workedOffDayLabel = (r) =>
  r.offDay && r.currentStatus !== 'absent'
    ? r.offDay.type === 'holiday' ? `Worked on holiday · ${r.offDay.name}` : 'Worked on weekly off'
    : null;

const displayStatus = (r) =>
  r.currentStatus === 'absent' && r.request?.status === 'pending' ? 'pending' : r.currentStatus;

const absentNote = (r) => {
  const req = r.request;
  if (req?.status === 'rejected') {
    return `Request rejected${req.reviewedByName ? ` by ${req.reviewedByName}` : ''}${req.rejectionReason ? `: ${req.rejectionReason}` : ''}`;
  }
  if (req?.status === 'pending') return req.reason ? `Request: ${req.reason}` : 'Request sent';
  if (r.absentSource === 'auto') return 'Missed check-in window';
  return r.absentReason || '';
};

// ── pending requests ─────────────────────────────────────────────────────────

const RequestRow = ({ r, isDarkMode, isOwn, review, busy }) => {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const roleCfg = ROLE_CFG[r.userRole] || defaultRole;

  const submit = async (action) => {
    try {
      await review.mutateAsync({ id: r._id, action, reason: action === 'reject' ? reason.trim() : undefined });
      toast.success(action === 'approve' ? 'Request approved' : 'Request rejected');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not update request');
    }
  };

  const btn = 'h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

  return (
    <div className={`px-4 py-3.5 border-t first:border-t-0 ${isDarkMode ? 'border-white/10' : 'border-gray-100'}`}>
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className={`w-9 h-9 rounded-xl ${roleCfg.avatar} flex items-center justify-center flex-shrink-0`}>
            <span className="text-white text-xs font-bold">{initials(r.userName)}</span>
          </div>
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              {r.userName}
              <span className={`ml-2 align-middle inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${roleCfg.bg}`}>{roleCfg.label}</span>
            </p>
            <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
              {dayjs(r.date).format('ddd, D MMM')} · requested at {fmtTime(r.request.requestedAt)}
            </p>
            <p className={`text-xs mt-1 break-words ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
              {r.request.reason || <span className="italic text-gray-400">No reason given</span>}
            </p>
          </div>
        </div>

        {r.request.status !== 'pending' ? (
          <div className="flex-shrink-0 md:text-right">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
              r.request.status === 'approved' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
            }`}>
              {r.request.status === 'approved' ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
              {r.request.status === 'approved' ? 'Approved' : 'Rejected'}
            </span>
            <p className={`text-xs mt-1 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
              {r.request.reviewedByName ? `by ${r.request.reviewedByName}` : ''}
              {r.request.reviewedAt && ` · ${dayjs(r.request.reviewedAt).format('D MMM, h:mm A')}`}
            </p>
            {r.request.status === 'rejected' && r.request.rejectionReason && (
              <p className={`text-xs mt-0.5 max-w-[260px] break-words ${isDarkMode ? 'text-red-300' : 'text-red-600'}`}>
                {r.request.rejectionReason}
              </p>
            )}
          </div>
        ) : isOwn ? (
          <p className={`text-xs ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>Your request — another admin must review it</p>
        ) : !rejecting ? (
          <div className="flex gap-2 flex-shrink-0">
            <button onClick={() => submit('approve')} disabled={busy} className={`${btn} bg-green-600 hover:bg-green-700 text-white`}>
              <Check className="w-4 h-4" />Approve
            </button>
            <button
              onClick={() => setRejecting(true)}
              disabled={busy}
              className={`${btn} border ${isDarkMode ? 'border-red-500/30 text-red-400 hover:bg-red-500/10' : 'border-red-200 text-red-600 hover:bg-red-50'}`}
            >
              <X className="w-4 h-4" />Reject
            </button>
          </div>
        ) : null}
      </div>

      {rejecting && (
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            autoFocus
            placeholder="Reason (optional) — shown to the employee"
            className={`flex-1 h-9 px-3 rounded-lg border text-sm focus:outline-none focus:ring-2 focus:ring-red-500/40 ${
              isDarkMode ? 'bg-white/5 border-white/10 text-white placeholder-gray-600' : 'bg-white border-gray-200 text-gray-900 placeholder-gray-400'
            }`}
          />
          <div className="flex gap-2">
            <button
              onClick={() => { setRejecting(false); setReason(''); }}
              disabled={busy}
              className={`${btn} border ${isDarkMode ? 'border-white/10 text-gray-300 hover:bg-white/5' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}
            >
              Cancel
            </button>
            <button onClick={() => submit('reject')} disabled={busy} className={`${btn} bg-red-600 hover:bg-red-700 text-white`}>
              Confirm Reject
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// ── overtime ─────────────────────────────────────────────────────────────────

const overtimeExtra = (ot) => Math.max(0, (ot?.workSeconds ?? 0) - (ot?.thresholdSeconds ?? 0));

// Same rule as the productivity report: no real shift runs this long.
const MAX_SESSION_SECONDS = 16 * 3600;
const hasMissedCheckout = (r) =>
  (r.sessions ?? []).some(
    (s) => s.type === 'work' && s.endTime &&
      (new Date(s.endTime) - new Date(s.startTime)) / 1000 > MAX_SESSION_SECONDS
  );

// Short note for the Work column; null when the day has no overtime.
const overtimeNote = (r) => {
  const ot = r.overtime;
  if (!ot) return null;
  const extra = toShort(overtimeExtra(ot));
  if (ot.status === 'pending') return { tone: 'amber', text: `+${extra} overtime · pending` };
  if (ot.status === 'approved') return { tone: 'green', text: `+${extra} overtime · approved` };
  return { tone: 'red', text: `+${extra} overtime · rejected` };
};

const NOTE_TONE = {
  amber: 'text-amber-600',
  green: 'text-green-600',
  red: 'text-red-500',
};

const OvertimeRow = ({ r, isDarkMode, isOwn, review, busy }) => {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const roleCfg = ROLE_CFG[r.userRole] || defaultRole;
  const ot = r.overtime;

  const submit = async (action) => {
    try {
      await review.mutateAsync({ id: r._id, action, reason: action === 'reject' ? reason.trim() : undefined });
      toast.success(action === 'approve' ? 'Overtime approved' : 'Overtime rejected');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not update overtime');
    }
  };

  const btn = 'h-9 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';

  return (
    <div className={`px-4 py-3.5 border-t first:border-t-0 ${isDarkMode ? 'border-white/10' : 'border-gray-100'}`}>
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className={`w-9 h-9 rounded-xl ${roleCfg.avatar} flex items-center justify-center flex-shrink-0`}>
            <span className="text-white text-xs font-bold">{initials(r.userName)}</span>
          </div>
          <div className="min-w-0">
            <p className={`text-sm font-semibold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>
              {r.userName}
              <span className={`ml-2 align-middle inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${roleCfg.bg}`}>{roleCfg.label}</span>
            </p>
            <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
              {dayjs(r.date).format('ddd, D MMM')} · in {fmtTime(r.checkInTime)} · out {fmtTime(r.checkOutTime)}
            </p>
            <p className={`text-xs mt-1 ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>
              Worked <span className="font-semibold font-mono">{toShort(ot.workSeconds)}</span>
              {' '}· limit {toShort(ot.thresholdSeconds)}
              {' '}· <span className="font-semibold text-amber-600">+{toShort(overtimeExtra(ot))} extra</span>
            </p>
            {hasMissedCheckout(r) && (
              <p className="text-xs mt-1 font-semibold text-red-500">
                Check-out likely missed — one work session ran over 16h. Usually reject this.
              </p>
            )}
          </div>
        </div>

        {ot.status !== 'pending' ? (
          <div className="flex-shrink-0 md:text-right">
            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
              ot.status === 'approved' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
            }`}>
              {ot.status === 'approved' ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
              {ot.status === 'approved' ? 'Approved' : 'Rejected'}
            </span>
            <p className={`text-xs mt-1 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
              {ot.reviewedByName ? `by ${ot.reviewedByName}` : ''}
              {ot.reviewedAt && ` · ${dayjs(ot.reviewedAt).format('D MMM, h:mm A')}`}
            </p>
            {ot.status === 'rejected' && ot.rejectionReason && (
              <p className={`text-xs mt-0.5 max-w-[260px] break-words ${isDarkMode ? 'text-red-300' : 'text-red-600'}`}>
                {ot.rejectionReason}
              </p>
            )}
          </div>
        ) : isOwn ? (
          <p className={`text-xs ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>Your overtime — another admin must review it</p>
        ) : !rejecting ? (
          <div className="flex gap-2 flex-shrink-0">
            <button onClick={() => submit('approve')} disabled={busy} className={`${btn} bg-green-600 hover:bg-green-700 text-white`}>
              <Check className="w-4 h-4" />Approve
            </button>
            <button
              onClick={() => setRejecting(true)}
              disabled={busy}
              className={`${btn} border ${isDarkMode ? 'border-red-500/30 text-red-400 hover:bg-red-500/10' : 'border-red-200 text-red-600 hover:bg-red-50'}`}
            >
              <X className="w-4 h-4" />Reject
            </button>
          </div>
        ) : null}
      </div>

      {rejecting && (
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            autoFocus
            placeholder="Reason (optional) — shown to the employee"
            className={`flex-1 h-9 px-3 rounded-lg border text-sm focus:outline-none focus:ring-2 focus:ring-red-500/40 ${
              isDarkMode ? 'bg-white/5 border-white/10 text-white placeholder-gray-600' : 'bg-white border-gray-200 text-gray-900 placeholder-gray-400'
            }`}
          />
          <div className="flex gap-2">
            <button
              onClick={() => { setRejecting(false); setReason(''); }}
              disabled={busy}
              className={`${btn} border ${isDarkMode ? 'border-white/10 text-gray-300 hover:bg-white/5' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}
            >
              Cancel
            </button>
            <button onClick={() => submit('reject')} disabled={busy} className={`${btn} bg-red-600 hover:bg-red-700 text-white`}>
              Confirm Reject
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const OvertimeTab = ({ isDarkMode, pendingCount }) => {
  const { user } = useAuthStore();
  const [status, setStatus] = useState('pending');
  const params = status ? { status } : {};
  const { data: records = [], isLoading } = useOvertimeRequests(params, { refetchInterval: 60_000 });
  const review = useReviewOvertime();
  const myId = String(user?.id ?? user?._id ?? '');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {REQUEST_FILTERS.map((f) => {
          const active = status === f.key;
          return (
            <button
              key={f.key || 'all'}
              onClick={() => setStatus(f.key)}
              className={`h-9 px-4 inline-flex items-center gap-2 rounded-full text-sm font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : isDarkMode
                  ? 'border-white/10 text-gray-300 hover:bg-white/5'
                  : 'border-gray-200 text-gray-700 hover:bg-gray-50'
              }`}
            >
              {f.label}
              {f.key === 'pending' && pendingCount > 0 && (
                <span className={`px-1.5 rounded-full text-xs font-bold ${active ? 'bg-white/25' : 'bg-amber-500 text-white'}`}>{pendingCount}</span>
              )}
            </button>
          );
        })}
        <p className={`text-xs ml-auto hidden sm:block ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
          Until approved, only the daily limit counts · approve to count the full time
        </p>
      </div>

      <div className={`rounded-2xl border overflow-hidden shadow-sm ${isDarkMode ? 'bg-[#111] border-white/10' : 'bg-white border-gray-200'}`}>
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
          </div>
        ) : records.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-2">
            <Timer className={`w-8 h-8 ${isDarkMode ? 'text-gray-600' : 'text-gray-300'}`} />
            <p className={`text-sm ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
              {status === 'pending' ? 'No overtime waiting. All caught up.' : 'No overtime here yet.'}
            </p>
          </div>
        ) : (
          records.map((r) => (
            <OvertimeRow
              key={r._id}
              r={r}
              isDarkMode={isDarkMode}
              isOwn={r.userId === myId}
              review={review}
              busy={review.isPending}
            />
          ))
        )}
      </div>
    </div>
  );
};

const REQUEST_FILTERS = [
  { key: 'pending', label: 'Pending' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: '', label: 'All' },
];

const RequestsTab = ({ isDarkMode, pendingCount }) => {
  const { user } = useAuthStore();
  const [status, setStatus] = useState('pending');
  const params = status ? { status } : {};
  const { data: requests = [], isLoading } = useAttendanceRequests(params, { refetchInterval: 60_000 });
  const review = useReviewRequest();
  const myId = String(user?.id ?? user?._id ?? '');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {REQUEST_FILTERS.map((f) => {
          const active = status === f.key;
          return (
            <button
              key={f.key || 'all'}
              onClick={() => setStatus(f.key)}
              className={`h-9 px-4 inline-flex items-center gap-2 rounded-full text-sm font-semibold border transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : isDarkMode
                  ? 'border-white/10 text-gray-300 hover:bg-white/5'
                  : 'border-gray-200 text-gray-700 hover:bg-gray-50'
              }`}
            >
              {f.label}
              {f.key === 'pending' && pendingCount > 0 && (
                <span className={`px-1.5 rounded-full text-xs font-bold ${active ? 'bg-white/25' : 'bg-amber-500 text-white'}`}>{pendingCount}</span>
              )}
            </button>
          );
        })}
        <p className={`text-xs ml-auto hidden sm:block ${isDarkMode ? 'text-gray-500' : 'text-gray-500'}`}>
          Approve to mark present · reject to keep absent
        </p>
      </div>

      <div className={`rounded-2xl border overflow-hidden shadow-sm ${isDarkMode ? 'bg-[#111] border-white/10' : 'bg-white border-gray-200'}`}>
        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
          </div>
        ) : requests.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-2">
            <Inbox className={`w-8 h-8 ${isDarkMode ? 'text-gray-600' : 'text-gray-300'}`} />
            <p className={`text-sm ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
              {status === 'pending' ? 'No requests waiting. All caught up.' : 'No requests here yet.'}
            </p>
          </div>
        ) : (
          requests.map((r) => (
            <RequestRow
              key={r._id}
              r={r}
              isDarkMode={isDarkMode}
              isOwn={r.userId === myId}
              review={review}
              busy={review.isPending}
            />
          ))
        )}
      </div>
    </div>
  );
};

const AttendanceManagement = () => {
  const { isDarkMode } = useTheme();
  const [filterMode, setFilterMode] = useState('day'); // 'day' | 'month'
  const [date, setDate] = useState(todayStr());
  const [month, setMonth] = useState(dayjs());
  const [roleFilter, setRoleFilter] = useState('');
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const [isExporting, setIsExporting] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [tab, setTab] = useState('attendance'); // 'attendance' | 'requests' | 'overtime'
  // Same queries the Requests/Overtime tabs use, so badges and lists share a cache.
  const { data: pendingRequests = [] } = useAttendanceRequests({ status: 'pending' }, { refetchInterval: 60_000 });
  const pendingCount = pendingRequests.length;
  const { data: pendingOvertime = [] } = useOvertimeRequests({ status: 'pending' }, { refetchInterval: 60_000 });
  const pendingOvertimeCount = pendingOvertime.length;

  const muiTheme = useMemo(
    () => createTheme({ palette: { mode: isDarkMode ? 'dark' : 'light' } }),
    [isDarkMode]
  );

  const monthRange = useMemo(
    () => ({ from: month.startOf('month').format('YYYY-MM-DD'), to: month.endOf('month').format('YYYY-MM-DD') }),
    [month]
  );

  const params = Object.fromEntries(
    Object.entries(
      filterMode === 'month'
        ? { ...monthRange, userRole: roleFilter || undefined }
        : { date, userRole: roleFilter || undefined }
    ).filter(([, v]) => v)
  );

  const { data: records = [], isLoading, refetch, isFetching } = useAllAttendance(params, { refetchInterval: 60_000 });
  const { data: summary } = useAttendanceSummary(date);

  useEffect(() => {
    if (!isFetching) setLastRefresh(new Date());
  }, [isFetching]);

  const handleDownload = async () => {
    if (isExporting || !records.length) {
      if (!records.length) toast.error('No records to export');
      return;
    }

    setIsExporting(true);
    try {
      const rows = records.map((r) => ({
        name: r.userName || '',
        phone: r.userPhone || '',
        role: r.userRole || '',
        date: r.date || '',
        status: r.currentStatus || '',
        checkIn: r.checkInTime ? new Date(r.checkInTime).toLocaleString('en-IN') : '',
        checkOut: r.checkOutTime ? new Date(r.checkOutTime).toLocaleString('en-IN') : '',
        workTime: toShort(r.totalWorkSeconds),
        countedTime: toShort(r.countedWorkSeconds ?? r.totalWorkSeconds),
        overtime: r.overtime ? `+${toShort(overtimeExtra(r.overtime))} ${r.overtime.status}` : '',
        overtimeReviewedBy: r.overtime?.reviewedByName || '',
        breakTime: toShort(r.totalBreakSeconds),
        breaks: r.sessions?.filter((s) => s.type === 'break').length ?? 0,
        absentReason: r.currentStatus === 'absent' ? absentNote(r) : '',
        request: r.request?.status || '',
        requestReason: r.request?.reason || '',
        reviewedBy: r.request?.reviewedByName || '',
        dayType: r.offDay ? r.offDay.name : 'Working day',
      }));

      const schema = [
        { column: 'Employee', type: String, width: 22, value: (r) => r.name },
        { column: 'Phone', type: String, width: 16, value: (r) => r.phone },
        { column: 'Role', type: String, width: 14, value: (r) => r.role },
        { column: 'Date', type: String, width: 14, value: (r) => r.date },
        { column: 'Day Type', type: String, width: 18, value: (r) => r.dayType },
        { column: 'Status', type: String, width: 14, value: (r) => r.status },
        { column: 'Check In', type: String, width: 20, value: (r) => r.checkIn },
        { column: 'Check Out', type: String, width: 20, value: (r) => r.checkOut },
        { column: 'Work Time', type: String, width: 14, value: (r) => r.workTime },
        { column: 'Counted Time', type: String, width: 14, value: (r) => r.countedTime },
        { column: 'Overtime', type: String, width: 20, value: (r) => r.overtime },
        { column: 'Overtime Reviewed By', type: String, width: 20, value: (r) => r.overtimeReviewedBy },
        { column: 'Break Time', type: String, width: 14, value: (r) => r.breakTime },
        { column: 'Breaks', type: Number, width: 10, value: (r) => r.breaks },
        { column: 'Absent Reason', type: String, width: 30, value: (r) => r.absentReason },
        { column: 'Request', type: String, width: 12, value: (r) => r.request },
        { column: 'Request Reason', type: String, width: 30, value: (r) => r.requestReason },
        { column: 'Reviewed By', type: String, width: 20, value: (r) => r.reviewedBy },
      ];

      const tag = filterMode === 'month' ? month.format('YYYY-MM') : date;
      await writeXlsxFile(rows, {
        schema,
        getHeaderStyle: () => ({
          fontWeight: 'bold',
          fontSize: 13,
          textColor: '#ffffff',
          backgroundColor: '#1f4e78',
          align: 'center',
          alignVertical: 'center',
          height: 26,
        }),
        fileName: `attendance-${tag}.xlsx`,
      });

      toast.success(`Downloaded ${rows.length} records`);
    } catch (error) {
      console.error('Failed to export attendance:', error);
      toast.error('Failed to download attendance Excel');
    } finally {
      setIsExporting(false);
    }
  };

  const summaryCards = [
    { title: 'Working',        value: summary?.working        ?? 0, icon: Play,   bgColor: 'from-green-500 to-emerald-600', shadow: 'shadow-green-500/20' },
    { title: 'On Break',       value: summary?.on_break       ?? 0, icon: Coffee, bgColor: 'from-amber-500 to-orange-500',  shadow: 'shadow-amber-500/20' },
    { title: 'Checked Out',    value: summary?.checked_out    ?? 0, icon: LogOut, bgColor: 'from-slate-500 to-gray-600',    shadow: 'shadow-gray-500/20'  },
    { title: 'Approved',       value: summary?.present        ?? 0, icon: BadgeCheck, bgColor: 'from-blue-500 to-indigo-600', shadow: 'shadow-blue-500/20' },
    { title: 'Absent',         value: summary?.absent         ?? 0, icon: CalendarX, bgColor: 'from-fuchsia-500 to-pink-600', shadow: 'shadow-pink-500/20' },
    { title: 'Not Checked In', value: summary?.not_checked_in ?? 0, icon: UserX,  bgColor: 'from-red-500 to-rose-600',      shadow: 'shadow-red-500/20'   },
  ];

  const surface = isDarkMode ? 'bg-[#111] border-white/10' : 'bg-white border-gray-200';
  const thClass = `px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide whitespace-nowrap ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`;
  const tdClass = `px-4 py-3.5 text-sm ${isDarkMode ? 'text-gray-300' : 'text-gray-700'}`;

  return (
    <DashboardLayout>
      <div className="py-8 px-4 md:px-6 space-y-6">

        {/* â”€â”€ header â”€â”€ */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className={`text-2xl font-bold ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>Attendance</h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-green-100 text-green-700 text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />Live
              </span>
            </div>
            <p className={`text-sm mt-1 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
              {tab === 'requests'
                ? `${pendingCount} request${pendingCount !== 1 ? 's' : ''} waiting for review`
                : tab === 'overtime'
                ? `${pendingOvertimeCount} overtime entr${pendingOvertimeCount !== 1 ? 'ies' : 'y'} waiting for review`
                : `${records.length} record${records.length !== 1 ? 's' : ''} · last refreshed ${lastRefresh.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`}
            </p>
          </div>

          {/* â”€â”€ filters â”€â”€ */}
          {tab === 'attendance' && (
          <ThemeProvider theme={muiTheme}>
            <LocalizationProvider dateAdapter={AdapterDayjs}>
              <div className="flex flex-wrap items-center gap-3">

                <ToggleButtonGroup
                  size="small"
                  exclusive
                  value={filterMode}
                  onChange={(_, v) => v && setFilterMode(v)}
                >
                  <ToggleButton value="day">Day</ToggleButton>
                  <ToggleButton value="month">Month</ToggleButton>
                </ToggleButtonGroup>

                {filterMode === 'day' ? (
                  <DatePicker
                    label="Date"
                    value={dayjs(date)}
                    onChange={(v) => v && setDate(v.format('YYYY-MM-DD'))}
                    slotProps={{ textField: { size: 'small' } }}
                  />
                ) : (
                  <DatePicker
                    label="Month"
                    views={['year', 'month']}
                    openTo="month"
                    value={month}
                    onChange={(v) => v && setMonth(v)}
                    slotProps={{ textField: { size: 'small' } }}
                  />
                )}

                <TextField
                  select
                  label="Role"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  size="small"
                  sx={{ minWidth: 130 }}
                  SelectProps={{ MenuProps: { disableScrollLock: true } }}
                >
                  <MenuItem value="">All Roles</MenuItem>
                  <MenuItem value="admin">Admin</MenuItem>
                  <MenuItem value="technician">Technician</MenuItem>
                  <MenuItem value="client">Client</MenuItem>
                </TextField>

                <button
                  onClick={() => refetch()}
                  disabled={isFetching}
                  className={`h-10 w-10 inline-flex items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:cursor-not-allowed ${isDarkMode ? 'border-white/10 hover:bg-white/10 text-gray-400' : 'border-gray-200 hover:bg-gray-50 text-gray-500'} disabled:opacity-50`}
                  title="Refresh now"
                >
                  <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
                </button>

                <button
                  onClick={() => setCalendarOpen(true)}
                  className={`h-10 px-4 inline-flex items-center gap-2 rounded-xl border transition-colors cursor-pointer text-sm font-semibold ${isDarkMode ? 'border-white/10 hover:bg-white/10 text-gray-200' : 'border-gray-200 hover:bg-gray-50 text-gray-700'}`}
                  title="Holidays & weekly off"
                >
                  <CalendarDays className="w-4 h-4" />
                  Holidays
                </button>

                <button
                  onClick={handleDownload}
                  disabled={isExporting || !records.length}
                  className={`h-10 px-4 inline-flex items-center gap-2 rounded-xl border transition-colors cursor-pointer disabled:cursor-not-allowed text-sm font-semibold ${isDarkMode ? 'border-white/10 hover:bg-white/10 text-gray-200' : 'border-gray-200 hover:bg-gray-50 text-gray-700'} disabled:opacity-50`}
                  title="Download as Excel"
                >
                  {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  Download
                </button>

              </div>
            </LocalizationProvider>
          </ThemeProvider>
          )}
        </div>

        {/* ── tabs ── */}
        <div className={`flex gap-1 border-b ${isDarkMode ? 'border-white/10' : 'border-gray-200'}`}>
          {[
            { key: 'attendance', label: 'Attendance', icon: Users },
            { key: 'requests', label: 'Requests', icon: Inbox },
            { key: 'overtime', label: 'Overtime', icon: Timer },
          ].map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`relative -mb-px h-11 px-4 inline-flex items-center gap-2 text-sm font-semibold border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-600 text-blue-600'
                    : `border-transparent ${isDarkMode ? 'text-gray-400 hover:text-gray-200' : 'text-gray-500 hover:text-gray-800'}`
                }`}
              >
                <t.icon className="w-4 h-4" />
                {t.label}
                {t.key === 'requests' && pendingCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full text-xs font-bold bg-amber-500 text-white">
                    {pendingCount}
                  </span>
                )}
                {t.key === 'overtime' && pendingOvertimeCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full text-xs font-bold bg-amber-500 text-white">
                    {pendingOvertimeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <HolidayCalendarDialog open={calendarOpen} onClose={() => setCalendarOpen(false)} isDarkMode={isDarkMode} />

        {tab === 'requests' ? (
          <RequestsTab isDarkMode={isDarkMode} pendingCount={pendingCount} />
        ) : tab === 'overtime' ? (
          <OvertimeTab isDarkMode={isDarkMode} pendingCount={pendingOvertimeCount} />
        ) : (
        <>
        {pendingOvertimeCount > 0 && (
          <button
            onClick={() => setTab('overtime')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl border text-left transition-colors cursor-pointer ${isDarkMode ? 'border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 text-amber-200' : 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'}`}
          >
            <Timer className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm flex-1">
              <span className="font-semibold">{pendingOvertimeCount} overtime entr{pendingOvertimeCount !== 1 ? 'ies' : 'y'}</span> waiting for review
            </span>
            <span className="text-sm font-semibold">Review →</span>
          </button>
        )}
        {pendingCount > 0 && (
          <button
            onClick={() => setTab('requests')}
            className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl border text-left transition-colors cursor-pointer ${isDarkMode ? 'border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 text-amber-200' : 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800'}`}
          >
            <Inbox className="w-5 h-5 flex-shrink-0" />
            <span className="text-sm flex-1">
              <span className="font-semibold">{pendingCount} attendance request{pendingCount !== 1 ? 's' : ''}</span> waiting for review
            </span>
            <span className="text-sm font-semibold">Review →</span>
          </button>
        )}

        {filterMode === 'day' && summary?.off_day && (
          <div className={`flex items-center gap-3 px-4 py-3 rounded-2xl border ${isDarkMode ? 'border-blue-500/30 bg-blue-500/5 text-blue-200' : 'border-blue-200 bg-blue-50 text-blue-800'}`}>
            <PartyPopper className="w-5 h-5 flex-shrink-0" />
            <p className="text-sm">
              <span className="font-semibold">{summary.off_day.name}</span>
              {' '}— nobody is marked absent on this day. Anyone who checks in is shown as worked on {summary.off_day.type === 'holiday' ? 'holiday' : 'weekly off'}.
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {summaryCards.map((card, i) => (
            <motion.div
              key={card.title}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06 }}
            >
              <div className={`group relative p-5 rounded-2xl border transition-all duration-300 overflow-hidden ${
                isDarkMode
                  ? 'bg-[#111] border-white/10'
                  : 'bg-white border-gray-200 hover:border-gray-300'
              }`}>
                <div className="relative flex items-center justify-between">
                  <div>
                    <p className={`text-xs font-medium mb-1 ${isDarkMode ? 'text-gray-400' : 'text-gray-500'}`}>{card.title}</p>
                    <p className={`text-3xl font-bold tabular-nums ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{card.value}</p>
                  </div>
                  <div className={`w-12 h-12 bg-gradient-to-br ${card.bgColor} rounded-xl flex items-center justify-center shadow-lg ${card.shadow} group-hover:scale-110 transition-transform duration-300`}>
                    <card.icon className="h-5 w-5 text-white" />
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        {/* â”€â”€ table â”€â”€ */}
        <div className={`rounded-2xl border overflow-hidden ${surface} shadow-sm`}>
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <div className="animate-spin w-8 h-8 rounded-full border-2 border-blue-600 border-t-transparent" />
              <p className={`text-sm ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>Loading attendance...</p>
            </div>
          ) : records.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center ${isDarkMode ? 'bg-white/10' : 'bg-gray-100'}`}>
                <Users className={`w-8 h-8 ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`} />
              </div>
              <p className={`font-medium ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                {filterMode === 'month' ? 'No records for this month' : 'No records for this date'}
              </p>
              <p className={`text-sm ${isDarkMode ? 'text-gray-600' : 'text-gray-400'}`}>Nobody has checked in yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className={isDarkMode ? 'bg-white/5' : 'bg-gray-50'}>
                  <tr>
                    <th className={thClass}>Employee</th>
                    <th className={thClass}>Role</th>
                    <th className={thClass}>Status</th>
                    <th className={thClass}><span className="flex items-center gap-1"><LogIn className="w-3.5 h-3.5" />In</span></th>
                    <th className={thClass}><span className="flex items-center gap-1"><LogOut className="w-3.5 h-3.5" />Out</span></th>
                    <th className={thClass}><span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />Work</span></th>
                    <th className={thClass}><span className="flex items-center gap-1"><Coffee className="w-3.5 h-3.5" />Break</span></th>
                    <th className={thClass}>Breaks</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => {
                    const isWorking = r.currentStatus === 'working';
                    const isOnBreak = r.currentStatus === 'on_break';
                    const roleCfg   = ROLE_CFG[r.userRole] || defaultRole;
                    const rowHighlight = isWorking
                      ? isDarkMode ? 'border-l-2 border-l-green-500/60 bg-green-950/10' : 'border-l-2 border-l-green-400 bg-green-50/40'
                      : isOnBreak
                      ? isDarkMode ? 'border-l-2 border-l-amber-500/60' : 'border-l-2 border-l-amber-400 bg-amber-50/20'
                      : '';

                    return (
                      <tr
                        key={r._id}
                        className={`border-t transition-colors ${isDarkMode ? 'border-white/10 hover:bg-white/5' : 'border-gray-100 hover:bg-gray-50/80'} ${rowHighlight}`}
                      >
                        <td className={`${tdClass} min-w-[180px]`}>
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-xl ${roleCfg.avatar} flex items-center justify-center flex-shrink-0 shadow-sm`}>
                              <span className="text-white text-xs font-bold">{initials(r.userName)}</span>
                            </div>
                            <div>
                              <p className={`font-semibold text-sm leading-tight ${isDarkMode ? 'text-white' : 'text-gray-900'}`}>{r.userName}</p>
                              <p className={`text-xs mt-0.5 ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>{r.userPhone}</p>
                            </div>
                          </div>
                        </td>

                        <td className={tdClass}>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${roleCfg.bg}`}>
                            {roleCfg.label}
                          </span>
                        </td>

                        <td className={tdClass}>
                          <StatusBadge status={displayStatus(r)} />
                          {r.currentStatus === 'absent' && absentNote(r) && (
                            <p className={`text-xs mt-1 max-w-[180px] truncate ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`} title={absentNote(r)}>
                              {absentNote(r)}
                            </p>
                          )}
                          {workedOffDayLabel(r) && (
                            <p className="text-xs mt-1 max-w-[200px] truncate font-medium text-blue-500" title={workedOffDayLabel(r)}>
                              {workedOffDayLabel(r)}
                            </p>
                          )}
                          {r.currentStatus !== 'absent' && r.request?.status === 'approved' && (
                            <p className={`text-xs mt-1 max-w-[180px] truncate ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>
                              Approved{r.request.reviewedByName ? ` by ${r.request.reviewedByName}` : ''}
                            </p>
                          )}
                        </td>

                        <td className={`${tdClass} font-mono text-xs tabular-nums`}>{fmtTime(r.checkInTime)}</td>
                        <td className={`${tdClass} font-mono text-xs tabular-nums ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>{fmtTime(r.checkOutTime)}</td>

                        <td className={tdClass}>
                          <LiveWorkTime
                            totalWorkSeconds={r.totalWorkSeconds}
                            currentSessionStart={r.currentSessionStart}
                            isWorking={isWorking}
                          />
                          {overtimeNote(r) && (
                            <p className={`text-xs mt-1 whitespace-nowrap font-medium ${NOTE_TONE[overtimeNote(r).tone]}`}>
                              {overtimeNote(r).text}
                            </p>
                          )}
                        </td>

                        <td className={`${tdClass} font-mono text-sm ${isDarkMode ? 'text-gray-500' : 'text-gray-400'}`}>{toShort(r.totalBreakSeconds)}</td>
                        <td className={`${tdClass} text-center`}>
                          <span className={`text-xs font-bold tabular-nums ${isDarkMode ? 'text-gray-400' : 'text-gray-600'}`}>
                            {r.sessions.filter((s) => s.type === 'break').length}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        </>
        )}

      </div>
    </DashboardLayout>
  );
};

export default AttendanceManagement;


