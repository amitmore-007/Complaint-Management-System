import React, { useEffect, useMemo, useState } from 'react';
import dayjs from 'dayjs';
import toast from 'react-hot-toast';
import { CalendarDays, Trash2, X, Loader2 } from 'lucide-react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { DateCalendar } from '@mui/x-date-pickers/DateCalendar';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { PickersDay } from '@mui/x-date-pickers/PickersDay';
import { useAttendanceCalendar, useSaveCalendar } from '../../../hooks/useAttendance';

// Weekdays as the backend numbers them: 1 = Monday … 7 = Sunday.
const WEEKDAYS = [
  { n: 1, short: 'Mon', long: 'Monday' },
  { n: 2, short: 'Tue', long: 'Tuesday' },
  { n: 3, short: 'Wed', long: 'Wednesday' },
  { n: 4, short: 'Thu', long: 'Thursday' },
  { n: 5, short: 'Fri', long: 'Friday' },
  { n: 6, short: 'Sat', long: 'Saturday' },
  { n: 7, short: 'Sun', long: 'Sunday' },
];

// Common Indian office patterns; anything else saved earlier shows as custom.
const PATTERNS = [
  { key: 'all', label: 'Every week', weeks: [] },
  { key: '2-4', label: '2nd & 4th only', weeks: [2, 4] },
  { key: '1-3', label: '1st & 3rd only', weeks: [1, 3] },
  { key: '1-3-5', label: '1st, 3rd & 5th only', weeks: [1, 3, 5] },
];

const patternKey = (weeks) =>
  PATTERNS.find((p) => p.weeks.join() === weeks.join())?.key ?? `custom:${weeks.join('-')}`;

const toWeekday = (d) => (d.day() === 0 ? 7 : d.day());

const isWeeklyOff = (d, rules) => {
  const rule = rules.find((r) => r.weekday === toWeekday(d));
  return !!rule && (rule.weeks.length === 0 || rule.weeks.includes(Math.ceil(d.date() / 7)));
};

// Calendar cell: holidays filled red, weekly offs muted.
const CalendarDay = ({ day, outsideCurrentMonth, holidayDates, weeklyOff, ...other }) => {
  const iso = day.format('YYYY-MM-DD');
  const isHoliday = !outsideCurrentMonth && holidayDates.has(iso);
  const isOff = !outsideCurrentMonth && !isHoliday && isWeeklyOff(day, weeklyOff);

  return (
    <PickersDay
      {...other}
      day={day}
      outsideCurrentMonth={outsideCurrentMonth}
      selected={false}
      sx={{
        ...(isHoliday && {
          bgcolor: '#dc2626',
          color: '#fff',
          fontWeight: 700,
          '&:hover, &:focus': { bgcolor: '#b91c1c' },
        }),
        ...(isOff && { color: 'text.disabled', textDecoration: 'line-through' }),
      }}
    />
  );
};

const HolidayCalendarDialog = ({ open, onClose, isDarkMode }) => {
  const { data: calendar, isLoading } = useAttendanceCalendar({ enabled: open });
  const saveMutation = useSaveCalendar();

  const [weeklyOff, setWeeklyOff] = useState([]);
  const [holidays, setHolidays] = useState([]); // [{ date, name }]
  const [viewYear, setViewYear] = useState(dayjs().year());
  const [range, setRange] = useState({ from: null, to: null, name: '' });

  // Fresh copy of the saved calendar each time the dialog opens.
  useEffect(() => {
    if (open && calendar) {
      setWeeklyOff(calendar.weeklyOff.map((r) => ({ ...r, weeks: [...r.weeks] })));
      setHolidays(calendar.holidays.map((h) => ({ date: h.date, name: h.name || '' })));
      setViewYear(dayjs().year());
      setRange({ from: null, to: null, name: '' });
    }
  }, [open, calendar]);

  const muiTheme = useMemo(() => createTheme({ palette: { mode: isDarkMode ? 'dark' : 'light' } }), [isDarkMode]);
  const holidayDates = useMemo(() => new Set(holidays.map((h) => h.date)), [holidays]);
  const yearHolidays = useMemo(
    () => holidays.filter((h) => h.date.startsWith(`${viewYear}-`)).sort((a, b) => a.date.localeCompare(b.date)),
    [holidays, viewYear]
  );

  if (!open) return null;

  const toggleWeekday = (n) =>
    setWeeklyOff((rules) =>
      rules.some((r) => r.weekday === n)
        ? rules.filter((r) => r.weekday !== n)
        : [...rules, { weekday: n, weeks: [] }].sort((a, b) => a.weekday - b.weekday)
    );

  const setPattern = (n, key) => {
    const preset = PATTERNS.find((p) => p.key === key);
    if (!preset) return;
    setWeeklyOff((rules) => rules.map((r) => (r.weekday === n ? { ...r, weeks: preset.weeks } : r)));
  };

  const toggleHoliday = (d) => {
    if (!d) return;
    const iso = d.format('YYYY-MM-DD');
    setHolidays((list) =>
      list.some((h) => h.date === iso) ? list.filter((h) => h.date !== iso) : [...list, { date: iso, name: '' }]
    );
  };

  // Every day from..to (inclusive) becomes a holiday with the same name;
  // dates already in the list just take the new name.
  const addRange = () => {
    const { from, to, name } = range;
    if (!from || !to) return toast.error('Pick both From and To dates');
    if (to.isBefore(from, 'day')) return toast.error('To date must be on or after From date');
    const days = to.diff(from, 'day') + 1;
    if (days > 31) return toast.error('A range can be at most 31 days');

    const dates = Array.from({ length: days }, (_, i) => from.add(i, 'day').format('YYYY-MM-DD'));
    setHolidays((list) => {
      const byDate = new Map(list.map((h) => [h.date, h]));
      for (const date of dates) byDate.set(date, { date, name: name.trim() || byDate.get(date)?.name || '' });
      return [...byDate.values()];
    });
    setViewYear(from.year());
    setRange({ from: null, to: null, name: '' });
    toast.success(`${days} day${days !== 1 ? 's' : ''} added — press Save to keep them`);
  };

  const renameHoliday = (date, name) =>
    setHolidays((list) => list.map((h) => (h.date === date ? { ...h, name } : h)));

  const handleSave = async () => {
    try {
      const saved = await saveMutation.mutateAsync({
        weeklyOff,
        holidays: holidays.map((h) => ({ date: h.date, name: h.name.trim() || null })),
      });
      toast.success(
        saved?.clearedAbsents
          ? `Calendar saved · ${saved.clearedAbsents} auto-absent record(s) on off days removed`
          : 'Calendar saved'
      );
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not save calendar');
    }
  };

  const text = isDarkMode ? 'text-white' : 'text-gray-900';
  const muted = isDarkMode ? 'text-gray-500' : 'text-gray-500';
  const border = isDarkMode ? 'border-white/10' : 'border-gray-200';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full sm:max-w-3xl max-h-[92vh] flex flex-col rounded-t-2xl sm:rounded-2xl border shadow-2xl ${isDarkMode ? 'bg-[#111] border-white/10' : 'bg-white border-gray-200'}`}
      >
        {/* header */}
        <div className={`px-5 py-4 flex items-center gap-3 border-b ${border}`}>
          <CalendarDays className="w-5 h-5 text-blue-500" />
          <div className="flex-1 min-w-0">
            <p className={`font-semibold ${text}`}>Holidays & Weekly Off</p>
            <p className={`text-xs ${muted}`}>Nobody is marked absent on these days. Anyone who works is shown as “worked on holiday”.</p>
          </div>
          <button onClick={onClose} className={`p-1.5 rounded-lg cursor-pointer ${isDarkMode ? 'hover:bg-white/10 text-gray-400' : 'hover:bg-gray-100 text-gray-500'}`}>
            <X className="w-5 h-5" />
          </button>
        </div>

        {isLoading || !calendar ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-blue-500" />
          </div>
        ) : (
          <div className="overflow-y-auto px-5 py-5 space-y-6">
            {/* weekly off */}
            <section className="space-y-3">
              <div>
                <p className={`text-sm font-semibold ${text}`}>Weekly off</p>
                <p className={`text-xs ${muted}`}>Tap the days the office is closed.</p>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAYS.map((d) => {
                  const on = weeklyOff.some((r) => r.weekday === d.n);
                  return (
                    <button
                      key={d.n}
                      onClick={() => toggleWeekday(d.n)}
                      className={`h-10 rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                        on
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : isDarkMode
                          ? 'border-white/10 text-gray-300 hover:bg-white/5'
                          : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
              {weeklyOff.length > 0 && (
                <div className={`rounded-xl border divide-y ${border} ${isDarkMode ? 'divide-white/10' : 'divide-gray-100'}`}>
                  {weeklyOff.map((r) => {
                    const key = patternKey(r.weeks);
                    return (
                      <div key={r.weekday} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className={`text-sm ${text}`}>{WEEKDAYS[r.weekday - 1].long}</span>
                        <select
                          value={key}
                          onChange={(e) => setPattern(r.weekday, e.target.value)}
                          className={`h-9 px-2 rounded-lg border text-sm cursor-pointer ${isDarkMode ? 'bg-[#1a1a1a] border-white/10 text-white' : 'bg-white border-gray-200 text-gray-900'}`}
                        >
                          {PATTERNS.map((p) => (
                            <option key={p.key} value={p.key}>{p.label}</option>
                          ))}
                          {key.startsWith('custom:') && (
                            <option value={key} disabled>Weeks {r.weeks.join(', ')} of the month</option>
                          )}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* holidays */}
            <section className="space-y-3">
              <div>
                <p className={`text-sm font-semibold ${text}`}>Holidays</p>
                <p className={`text-xs ${muted}`}>
                  Tap as many dates as you like (tap again to remove), or add a range of days at once. Names are optional.
                </p>
              </div>

              {/* range: several consecutive days with one name */}
              <div className={`rounded-xl border p-3 space-y-2 ${border}`}>
                <p className={`text-xs font-semibold uppercase tracking-wide ${muted}`}>Add a range</p>
                <ThemeProvider theme={muiTheme}>
                  <LocalizationProvider dateAdapter={AdapterDayjs}>
                    <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1.3fr_auto] gap-2">
                      <DatePicker
                        label="From"
                        value={range.from}
                        onChange={(v) => setRange((r) => ({ ...r, from: v, to: r.to ?? v }))}
                        slotProps={{ textField: { size: 'small' } }}
                      />
                      <DatePicker
                        label="To"
                        value={range.to}
                        minDate={range.from ?? undefined}
                        onChange={(v) => setRange((r) => ({ ...r, to: v }))}
                        slotProps={{ textField: { size: 'small' } }}
                      />
                      <input
                        value={range.name}
                        onChange={(e) => setRange((r) => ({ ...r, name: e.target.value }))}
                        maxLength={80}
                        placeholder="Name, e.g. Diwali"
                        className={`col-span-2 sm:col-span-1 h-10 px-3 rounded-lg border text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                          isDarkMode ? 'bg-white/5 border-white/10 text-white placeholder-gray-600' : 'bg-white border-gray-200 text-gray-900 placeholder-gray-400'
                        }`}
                      />
                      <button
                        onClick={addRange}
                        disabled={!range.from || !range.to}
                        className="col-span-2 sm:col-span-1 h-10 px-4 rounded-lg text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      >
                        Add days
                      </button>
                    </div>
                  </LocalizationProvider>
                </ThemeProvider>
              </div>

              <div className="flex flex-col md:flex-row gap-4">
                <div className={`rounded-xl border self-center md:self-start ${border}`}>
                  <ThemeProvider theme={muiTheme}>
                    <LocalizationProvider dateAdapter={AdapterDayjs}>
                      <DateCalendar
                        value={null}
                        views={['year', 'day']}
                        // 'partial' is a year pick on the way to the day view, not a date.
                        onChange={(d, state) => state === 'finish' && toggleHoliday(d)}
                        onMonthChange={(m) => setViewYear(m.year())}
                        onYearChange={(y) => setViewYear(y.year())}
                        slots={{ day: CalendarDay }}
                        slotProps={{ day: { holidayDates, weeklyOff } }}
                      />
                    </LocalizationProvider>
                  </ThemeProvider>
                </div>

                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-semibold uppercase tracking-wide mb-2 ${muted}`}>
                    {viewYear} · {yearHolidays.length} holiday{yearHolidays.length !== 1 ? 's' : ''}
                  </p>
                  {yearHolidays.length === 0 ? (
                    <p className={`text-sm py-6 text-center rounded-xl border border-dashed ${border} ${muted}`}>
                      No holidays in {viewYear} yet.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {yearHolidays.map((h) => {
                        const d = dayjs(h.date);
                        const past = d.isBefore(dayjs(), 'day');
                        return (
                          <div key={h.date} className={`flex items-center gap-2 ${past ? 'opacity-60' : ''}`}>
                            <div className="w-16 flex-shrink-0 text-center rounded-lg bg-red-600/10 py-1">
                              <p className="text-sm font-bold text-red-500 leading-tight">{d.format('D MMM')}</p>
                              <p className={`text-[11px] ${muted}`}>{d.format('ddd')}</p>
                            </div>
                            <input
                              value={h.name}
                              onChange={(e) => renameHoliday(h.date, e.target.value)}
                              maxLength={80}
                              placeholder="Name, e.g. Diwali"
                              className={`flex-1 min-w-0 h-9 px-3 rounded-lg border text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 ${
                                isDarkMode ? 'bg-white/5 border-white/10 text-white placeholder-gray-600' : 'bg-white border-gray-200 text-gray-900 placeholder-gray-400'
                              }`}
                            />
                            <button
                              onClick={() => toggleHoliday(d)}
                              title="Remove"
                              className={`p-2 rounded-lg cursor-pointer ${isDarkMode ? 'text-gray-500 hover:bg-red-500/10 hover:text-red-400' : 'text-gray-400 hover:bg-red-50 hover:text-red-600'}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* footer */}
        <div className={`px-5 py-3 flex justify-end gap-2 border-t ${border}`}>
          <button
            onClick={onClose}
            className={`h-10 px-4 rounded-lg text-sm font-semibold border cursor-pointer ${isDarkMode ? 'border-white/10 text-gray-300 hover:bg-white/5' : 'border-gray-200 text-gray-700 hover:bg-gray-50'}`}
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saveMutation.isPending || !calendar}
            className="h-10 px-5 rounded-lg text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            {saveMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
};

export default HolidayCalendarDialog;
