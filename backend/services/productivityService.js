import { DateTime } from "luxon";

import { attendanceData } from "../data/attendanceData.js";
import { statsData } from "../data/statsData.js";
import { isValidId } from "../data/complaintData.js";
import { attendanceService } from "./attendanceService.js";
import { createHttpError } from "../utils/httpError.js";

/**
 * Technician productivity: attendance time against time spent on complaints.
 *
 * Complaint time is the part of a technician's checked-in work sessions that
 * overlaps a complaint they had in progress (Start Work → resolved). Measuring
 * it inside attendance means an overnight or multi-day complaint never counts
 * hours the technician was not on duty, and overlapping complaints are never
 * counted twice. Everything else on duty — travel, waiting, idle — is "other".
 *
 * Days follow the attendance record's date (IST), so a night shift belongs to
 * the day it was checked in, exactly as on the Attendance page. Only closed
 * work sessions count; a session still running is counted once it ends.
 */

// Attendance dates are IST calendar days, so periods are too.
const TIMEZONE = "Asia/Kolkata";
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const INTERVALS = ["day", "week", "month"];
const MAX_RANGE_DAYS = 366;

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

const toIstDate = (date) => DateTime.fromJSDate(new Date(date)).setZone(TIMEZONE).toISODate();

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
 * When a complaint's work ended. Resolved: its resolution time. Still in
 * progress: now, but never past the end of the IST day it was started — a
 * complaint left open for weeks must not swallow every later work session.
 */
const complaintEndMs = (complaint, nowMs) => {
  const resolved = complaint.completedAt ?? complaint.resolvedAt;
  if (resolved) return new Date(resolved).getTime();
  if (complaint.status !== "in-progress") return null;
  const endOfStartDay = DateTime.fromJSDate(new Date(complaint.startedAt))
    .setZone(TIMEZONE)
    .endOf("day")
    .toMillis();
  return Math.min(nowMs, endOfStartDay);
};

const blankTotals = () => ({
  attendanceSeconds: 0,
  countedSeconds: 0,
  complaintSeconds: 0,
  otherSeconds: 0,
  resolvedCount: 0,
  daysWorked: 0,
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

    const [records, complaints, resolutions] = await Promise.all([
      attendanceData.listTechniciansBetween({ from: fromIso, to: toIso }),
      // A night shift on the last day runs past midnight; look one day further.
      statsData.technicianWorkIntervals({
        from: rangeStart,
        to: toDay.plus({ days: 2 }).toJSDate(),
      }),
      statsData.technicianResolutions({ from: rangeStart, to: rangeEnd }),
    ]);

    const nowMs = Date.now();

    // technicianId -> merged complaint intervals
    const complaintIntervals = new Map();
    for (const complaint of complaints) {
      const endMs = complaintEndMs(complaint, nowMs);
      if (endMs == null) continue;
      const id = String(complaint.assignedTechnician);
      if (!complaintIntervals.has(id)) complaintIntervals.set(id, []);
      complaintIntervals.get(id).push([new Date(complaint.startedAt).getTime(), endMs]);
    }
    for (const [id, intervals] of complaintIntervals) {
      complaintIntervals.set(id, mergeIntervals(intervals));
    }

    const technicians = new Map();
    const techFor = (id, fallbackName) => {
      if (!technicians.has(id)) {
        technicians.set(id, {
          technicianId: id,
          technicianName: fallbackName || "Unknown",
          totals: blankTotals(),
          periods: new Map(),
        });
      }
      const tech = technicians.get(id);
      if (fallbackName && tech.technicianName === "Unknown") tech.technicianName = fallbackName;
      return tech;
    };
    const addToPeriod = (tech, key, delta) => {
      if (!tech.periods.has(key)) tech.periods.set(key, blankTotals());
      addInto(tech.periods.get(key), delta);
      addInto(tech.totals, delta);
    };

    for (const record of records) {
      const workIntervals = mergeIntervals(
        (record.sessions ?? [])
          .filter((s) => s.type === "work" && s.startTime && s.endTime)
          .map((s) => [new Date(s.startTime).getTime(), new Date(s.endTime).getTime()]),
      );
      const attendanceSeconds = record.totalWorkSeconds || 0;
      if (attendanceSeconds <= 0 && workIntervals.length === 0) continue;

      const id = String(record.userId);
      const complaintSeconds = Math.min(
        attendanceSeconds,
        overlapSeconds(workIntervals, complaintIntervals.get(id) ?? []),
      );

      addToPeriod(techFor(id, record.userName), periodKey(record.date, period), {
        ...blankTotals(),
        attendanceSeconds,
        countedSeconds: attendanceService.countedWorkSeconds(record),
        complaintSeconds,
        otherSeconds: attendanceSeconds - complaintSeconds,
        daysWorked: 1,
        overtimePending: record.overtime?.status === "pending" ? 1 : 0,
      });
    }

    for (const complaint of resolutions) {
      const date = toIstDate(complaint.completedAt ?? complaint.resolvedAt);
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
      thresholdSeconds: attendanceService.overtimeThresholdSeconds(),
      technicians: rows,
    };
  },
};

// Exported for tests.
export const _internal = { mergeIntervals, overlapSeconds, periodKey, complaintEndMs };
