import { DateTime } from "luxon";

import { attendanceData } from "../data/attendanceData.js";
import { holidayData } from "../data/holidayData.js";
import { systemSettingData } from "../data/systemSettingData.js";
import { createHttpError } from "../utils/httpError.js";

/**
 * Company holidays and weekly offs. On an off day nobody is auto-marked
 * absent and check-in is open all day; anyone who does check in is a normal
 * present day, shown as "worked on holiday".
 *
 * Weekly off rules: { weekday: 1 (Mon) … 7 (Sun), weeks: [] }. An empty
 * `weeks` means every week; otherwise the nth occurrence in the month, so
 * { weekday: 6, weeks: [2, 4] } is the 2nd and 4th Saturday.
 */

const TIMEZONE = "Asia/Kolkata";
const WEEKLY_OFF_KEY = "attendance:weeklyOff";
// Until an admin sets it: Sundays off.
const DEFAULT_WEEKLY_OFF = [{ weekday: 7, weeks: [] }];
// A calendar change also clears auto-absents this far back.
const CLEANUP_DAYS = 62;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const normalizeWeeklyOff = (rules) => {
  if (!Array.isArray(rules)) throw createHttpError(400, "weeklyOff must be a list");

  const byDay = new Map();
  for (const rule of rules) {
    const weekday = Number(rule?.weekday);
    if (!Number.isInteger(weekday) || weekday < 1 || weekday > 7) {
      throw createHttpError(400, "weekday must be 1 (Mon) to 7 (Sun)");
    }
    const weeks = [...new Set((rule.weeks ?? []).map(Number))].sort();
    if (weeks.some((w) => !Number.isInteger(w) || w < 1 || w > 5)) {
      throw createHttpError(400, "weeks must be between 1 and 5");
    }
    // All five weeks is the same as every week.
    byDay.set(weekday, weeks.length === 5 ? [] : weeks);
  }
  return [...byDay].sort(([a], [b]) => a - b).map(([weekday, weeks]) => ({ weekday, weeks }));
};

const getWeeklyOff = async () => {
  const setting = await systemSettingData.findByKey({ key: WEEKLY_OFF_KEY });
  if (!setting?.stringValue) return DEFAULT_WEEKLY_OFF;
  try {
    return normalizeWeeklyOff(JSON.parse(setting.stringValue));
  } catch {
    return DEFAULT_WEEKLY_OFF;
  }
};

const isWeeklyOff = (day, rules) => {
  const rule = rules.find((r) => r.weekday === day.weekday);
  if (!rule) return false;
  return rule.weeks.length === 0 || rule.weeks.includes(Math.ceil(day.day / 7));
};

const offDayInfo = (date, rules, holidaysByDate) => {
  const holiday = holidaysByDate.get(date);
  if (holiday) return { type: "holiday", name: holiday.name || "Holiday" };
  if (isWeeklyOff(DateTime.fromISO(date, { zone: TIMEZONE }), rules)) {
    return { type: "weekly_off", name: "Weekly off" };
  }
  return null;
};

/** { type: "holiday"|"weekly_off", name } for an off day, else null. */
const dayOff = async (date) => {
  const [rules, holiday] = await Promise.all([getWeeklyOff(), holidayData.findByDate(date)]);
  return offDayInfo(date, rules, new Map(holiday ? [[date, holiday]] : []));
};

/** Off-day info for each date in a set, with two queries total. */
const offDaysFor = async (dates) => {
  const sorted = [...new Set(dates)].filter((d) => ISO_DATE.test(d)).sort();
  if (sorted.length === 0) return new Map();

  const [rules, holidays] = await Promise.all([
    getWeeklyOff(),
    holidayData.listBetween({ from: sorted[0], to: sorted[sorted.length - 1] }),
  ]);
  const holidaysByDate = new Map(holidays.map((h) => [h.date, h]));
  return new Map(sorted.map((d) => [d, offDayInfo(d, rules, holidaysByDate)]));
};

/** Plain records with `offDay` attached, for the attendance read APIs. */
const annotate = async (records) => {
  const offDays = await offDaysFor(records.map((r) => r.date));
  return records.map((r) => ({
    ...(typeof r.toObject === "function" ? r.toObject() : r),
    offDay: offDays.get(r.date) ?? null,
  }));
};

const getCalendar = async () => {
  const [weeklyOff, holidays] = await Promise.all([getWeeklyOff(), holidayData.listAll()]);
  return {
    weeklyOff,
    holidays: holidays.map((h) => ({ date: h.date, name: h.name })),
  };
};

/**
 * Replace the whole calendar. Auto-absents from the last two months that now
 * fall on an off day are removed, so a holiday added late doesn't cost anyone
 * a day's pay. Absents the user marked, or ones with a request, are kept.
 */
const saveCalendar = async ({ weeklyOff, holidays, adminId }) => {
  const rules = normalizeWeeklyOff(weeklyOff);

  if (!Array.isArray(holidays)) throw createHttpError(400, "holidays must be a list");
  const wanted = new Map();
  for (const h of holidays) {
    const date = String(h?.date ?? "");
    if (!ISO_DATE.test(date) || !DateTime.fromISO(date).isValid) {
      throw createHttpError(400, `Invalid holiday date: ${date}`);
    }
    const name = typeof h.name === "string" ? h.name.trim().slice(0, 80) || null : null;
    wanted.set(date, { date, name });
  }

  const existing = await holidayData.listAll();
  const removed = existing.map((h) => h.date).filter((d) => !wanted.has(d));

  await Promise.all([
    holidayData.deleteDates(removed),
    holidayData.upsertMany([...wanted.values()], adminId ? String(adminId) : null),
    systemSettingData.upsert({ key: WEEKLY_OFF_KEY, set: { stringValue: JSON.stringify(rules) } }),
  ]);

  const today = DateTime.now().setZone(TIMEZONE);
  const autoAbsents = await attendanceData.listAutoAbsentBetween({
    from: today.minus({ days: CLEANUP_DAYS }).toISODate(),
    to: today.toISODate(),
  });
  const offDays = await offDaysFor(autoAbsents.map((r) => r.date));
  const clearIds = autoAbsents.filter((r) => offDays.get(r.date)).map((r) => r._id);
  await attendanceData.deleteByIds(clearIds);

  return { ...(await getCalendar()), clearedAbsents: clearIds.length };
};

export const calendarService = { dayOff, offDaysFor, annotate, getCalendar, saveCalendar };
