import { DateTime } from "luxon";

import { attendanceData } from "../data/attendanceData.js";
import { statsData } from "../data/statsData.js";
import { isValidId } from "../data/complaintData.js";
import { attendanceService } from "./attendanceService.js";
import { createHttpError } from "../utils/httpError.js";

/**
 * Technician productivity: attendance time against time spent on complaints.
 *
 * Attendance is rebuilt from the work sessions themselves rather than the
 * stored daily total, because real-world records are messy:
 *  - A session belongs to the IST day it started. A break left running
 *    overnight and ended next morning puts that morning's work on yesterday's
 *    record; counting by session start puts it back on the right day.
 *  - A session longer than MAX_SESSION_HOURS is a missed check-out, not a
 *    shift. It is capped at the daily limit and the day is flagged.
 *  - Sessions are merged before summing, so nothing is ever counted twice.
 *
 * Complaint time is the part of those work sessions that overlaps a complaint
 * the technician had in progress (Start Work → resolved), with overlapping
 * complaints counted once. A complaint that spans days counts only on the day
 * it was started and the day it was resolved — the days between were spent on
 * other work. Everything else on duty (travel, waiting, idle) is "other".
 *
 * Only closed work sessions count; a session still running is counted once it
 * ends.
 */

// Attendance dates are IST calendar days, so periods are too.
const TIMEZONE = "Asia/Kolkata";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const INTERVALS = ["day", "week", "month"];
const MAX_RANGE_DAYS = 366;
// No real shift runs this long; anything longer is a forgotten check-out.
const MAX_SESSION_HOURS = 16;
// A record dated a few days earlier can still hold sessions that start in range.
const RECORD_LOOKBACK_DAYS = 3;

const parseDay = (value, name) => {
  const day = ISO_DATE.test(String(value ?? ""))
    ? DateTime.fromISO(value, { zone: TIMEZONE })
    : null;
  if (!day?.isValid) throw createHttpError(400, `${name} must be a date (YYYY-MM-DD)`);
  return day.startOf("day");
};

/** day → YYYY-MM-DD, week → its Monday (YYYY-MM-DD), month → YYYY-MM. */
const periodKey = (isoDate, interval) => {
  if (interval === "day") return isoDate;
  const day = DateTime.fromISO(isoDate, { zone: TIMEZONE });
  return interval === "week" ? day.startOf("week").toISODate() : day.toFormat("yyyy-MM");
};

const istDateOfMs = (ms) => DateTime.fromMillis(ms).setZone(TIMEZONE).toISODate();
const endOfIstDayMs = (ms) => DateTime.fromMillis(ms).setZone(TIMEZONE).endOf("day").toMillis();
const startOfIstDayMs = (ms) => DateTime.fromMillis(ms).setZone(TIMEZONE).startOf("day").toMillis();

/** Sorted, non-overlapping [startMs, endMs] pairs. */
const mergeIntervals = (intervals) => {
  const sorted = intervals.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [s, e] of sorted) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }
  return merged;
};

const totalSeconds = (merged) =>
  Math.floor(merged.reduce((sum, [s, e]) => sum + (e - s), 0) / 1000);

/** Whole seconds where two merged interval lists overlap. */
const overlapSeconds = (a, b) => {
  let i = 0;
  let j = 0;
  let ms = 0;
  while (i < a.length && j < b.length) {
    const start = Math.max(a[i][0], b[j][0]);
    const end = Math.min(a[i][1], b[j][1]);
    if (end > start) ms += end - start;
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return Math.floor(ms / 1000);
};

/**
 * The windows in which a complaint counts as being worked on:
 *  - resolved the same IST day: Start Work → resolved
 *  - resolved on a later day: the rest of the start day, and the resolve day
 *    up to resolution — never the days in between
 *  - still in progress: Start Work → now, but not past the start day, so a
 *    complaint left open for weeks cannot swallow later work
 */
const complaintSegments = (complaint, nowMs) => {
  const startMs = new Date(complaint.startedAt).getTime();
  const startDayEnd = endOfIstDayMs(startMs);
  const resolved = complaint.completedAt ?? complaint.resolvedAt;

  if (!resolved) {
    if (complaint.status !== "in-progress") return [];
    return [[startMs, Math.min(nowMs, startDayEnd)]];
  }

  const endMs = new Date(resolved).getTime();
  if (endMs <= startDayEnd) return [[startMs, endMs]];
  return [
    [startMs, startDayEnd],
    [startOfIstDayMs(endMs), endMs],
  ];
};

/**
 * A technician's closed work sessions as [startMs, endMs], each tagged with the
 * IST day it started. Sessions over MAX_SESSION_HOURS are capped at the daily
 * limit and marked as a missed check-out.
 */
const workSessions = (record, capSeconds) =>
  (record.sessions ?? [])
    .filter((s) => s.type === "work" && s.startTime && s.endTime)
    .map((s) => {
      const startMs = new Date(s.startTime).getTime();
      let endMs = new Date(s.endTime).getTime();
      const missedCheckout = endMs - startMs > MAX_SESSION_HOURS * 3600 * 1000;
      if (missedCheckout) endMs = startMs + capSeconds * 1000;
      return { day: istDateOfMs(startMs), interval: [startMs, endMs], missedCheckout };
    });

const blankTotals = () => ({
  attendanceSeconds: 0,
  countedSeconds: 0,
  complaintSeconds: 0,
  otherSeconds: 0,
  resolvedCount: 0,
  daysWorked: 0,
  missedCheckoutDays: 0,
  overtimePending: 0,
});

const addInto = (target, delta) => {
  for (const key of Object.keys(delta)) target[key] += delta[key];
};

export const productivityService = {
  /**
   * @param from YYYY-MM-DD, inclusive (IST)
   * @param to   YYYY-MM-DD, inclusive (IST)
   * @param interval day | week | month
   */
  getTechnicianProductivity: async ({ from, to, interval }) => {
    const fromDay = parseDay(from, "from");
    const toDay = parseDay(to, "to");
    const period = INTERVALS.includes(interval) ? interval : "day";

    if (toDay < fromDay) throw createHttpError(400, "'to' must be on or after 'from'");
    if (toDay.diff(fromDay, "days").days + 1 > MAX_RANGE_DAYS) {
      throw createHttpError(400, `Pick a range of at most ${MAX_RANGE_DAYS} days`);
    }

    const fromIso = fromDay.toISODate();
    const toIso = toDay.toISODate();
    const rangeStart = fromDay.toJSDate();
    const rangeEnd = toDay.plus({ days: 1 }).toJSDate();
    const thresholdSeconds = attendanceService.overtimeThresholdSeconds();

    const [records, complaints, resolutions] = await Promise.all([
      attendanceData.listTechniciansBetween({
        from: fromDay.minus({ days: RECORD_LOOKBACK_DAYS }).toISODate(),
        to: toIso,
      }),
      // A session on the last day can run past midnight; look further ahead.
      statsData.technicianWorkIntervals({
        from: fromDay.minus({ days: 1 }).toJSDate(),
        to: toDay.plus({ days: 2 }).toJSDate(),
      }),
      statsData.technicianResolutions({ from: rangeStart, to: rangeEnd }),
    ]);

    const nowMs = Date.now();

    // technicianId -> merged complaint windows
    const complaintWindows = new Map();
    for (const complaint of complaints) {
      const id = String(complaint.assignedTechnician);
      if (!complaintWindows.has(id)) complaintWindows.set(id, []);
      complaintWindows.get(id).push(...complaintSegments(complaint, nowMs));
    }
    for (const [id, windows] of complaintWindows) {
      complaintWindows.set(id, mergeIntervals(windows));
    }

    // technicianId -> day -> { intervals, missedCheckout }; plus each record by
    // `${id}|${date}` for its overtime decision.
    const days = new Map();
    const recordByDay = new Map();
    const names = new Map();
    const overtimePendingRecords = [];

    for (const record of records) {
      const id = String(record.userId);
      if (record.userName) names.set(id, record.userName);
      recordByDay.set(`${id}|${record.date}`, record);
      if (
        record.overtime?.status === "pending" &&
        record.date >= fromIso &&
        record.date <= toIso
      ) {
        overtimePendingRecords.push(record);
      }

      for (const session of workSessions(record, thresholdSeconds)) {
        if (session.day < fromIso || session.day > toIso) continue;
        if (!days.has(id)) days.set(id, new Map());
        const byDay = days.get(id);
        if (!byDay.has(session.day)) byDay.set(session.day, { intervals: [], missedCheckout: false });
        const entry = byDay.get(session.day);
        entry.intervals.push(session.interval);
        entry.missedCheckout ||= session.missedCheckout;
      }
    }

    const technicians = new Map();
    const techFor = (id) => {
      if (!technicians.has(id)) {
        technicians.set(id, {
          technicianId: id,
          technicianName: names.get(id) || "Unknown",
          totals: blankTotals(),
          periods: new Map(),
        });
      }
      return technicians.get(id);
    };
    const addToPeriod = (tech, key, delta) => {
      if (!tech.periods.has(key)) tech.periods.set(key, blankTotals());
      addInto(tech.periods.get(key), delta);
      addInto(tech.totals, delta);
    };

    for (const [id, byDay] of days) {
      const complaintsForTech = complaintWindows.get(id) ?? [];
      for (const [day, entry] of byDay) {
        const work = mergeIntervals(entry.intervals);
        const attendanceSeconds = totalSeconds(work);
        if (attendanceSeconds <= 0) continue;

        const complaintSeconds = Math.min(
          attendanceSeconds,
          overlapSeconds(work, complaintsForTech),
        );

        // Counted: capped at the limit unless that day's overtime was approved,
        // and then only up to the total the admin reviewed.
        const overtime = recordByDay.get(`${id}|${day}`)?.overtime;
        const countedSeconds =
          overtime?.status === "approved"
            ? Math.min(attendanceSeconds, overtime.workSeconds)
            : Math.min(attendanceSeconds, overtime?.thresholdSeconds ?? thresholdSeconds);

        addToPeriod(techFor(id), periodKey(day, period), {
          ...blankTotals(),
          attendanceSeconds,
          countedSeconds,
          complaintSeconds,
          otherSeconds: attendanceSeconds - complaintSeconds,
          daysWorked: 1,
          missedCheckoutDays: entry.missedCheckout ? 1 : 0,
        });
      }
    }

    for (const record of overtimePendingRecords) {
      addToPeriod(techFor(String(record.userId)), periodKey(record.date, period), {
        ...blankTotals(),
        overtimePending: 1,
      });
    }

    for (const complaint of resolutions) {
      const date = istDateOfMs(new Date(complaint.completedAt ?? complaint.resolvedAt).getTime());
      if (date < fromIso || date > toIso) continue;
      addToPeriod(techFor(String(complaint.assignedTechnician)), periodKey(date, period), {
        ...blankTotals(),
        resolvedCount: 1,
      });
    }

    // Current names win over the name stored on old attendance records.
    const users = await statsData.findTechniciansByIds([...technicians.keys()].filter(isValidId));
    for (const user of users) {
      const tech = technicians.get(String(user._id));
      if (tech) tech.technicianName = user.name || tech.technicianName;
    }

    const rows = [...technicians.values()]
      .map((tech) => ({
        technicianId: tech.technicianId,
        technicianName: tech.technicianName,
        ...tech.totals,
        periods: [...tech.periods.entries()]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, totals]) => ({ period: key, ...totals })),
      }))
      .sort(
        (a, b) =>
          b.attendanceSeconds - a.attendanceSeconds ||
          b.resolvedCount - a.resolvedCount ||
          a.technicianName.localeCompare(b.technicianName),
      );

    return {
      interval: period,
      from: fromIso,
      to: toIso,
      timezone: TIMEZONE,
      thresholdSeconds,
      maxSessionHours: MAX_SESSION_HOURS,
      technicians: rows,
    };
  },
};

// Exported for tests.
export const _internal = {
  mergeIntervals,
  overlapSeconds,
  periodKey,
  complaintSegments,
  workSessions,
  MAX_SESSION_HOURS,
};
