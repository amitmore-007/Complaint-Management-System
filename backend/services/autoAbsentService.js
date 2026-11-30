import { DateTime } from "luxon";
import { attendanceData } from "../data/attendanceData.js";
import { userData } from "../data/userData.js";
import { systemSettingData } from "../data/systemSettingData.js";
import { attendanceService } from "./attendanceService.js";
import { calendarService } from "./calendarService.js";

/**
 * Marks every active admin and technician absent once the day's check-in
 * window has closed without a record from them.
 *
 * Same trigger model as the daily report: Render's free plan sleeps the
 * server, so server start (any request wakes it), a periodic tick, attendance
 * reads and the optional external cron all call ensureMarked(), which claims
 * each day once. The past week is re-checked too, so days the server slept
 * through still get closed out.
 */

const TIMEZONE = "Asia/Kolkata";
const ROLES = ["admin", "technician"];
const STALE_CLAIM_MINUTES = 15;
const CATCH_UP_INTERVAL_MS = 30 * 60 * 1000;
const CATCH_UP_DAYS = 7;
const NUDGE_THROTTLE_MS = 5 * 60 * 1000;

const ensureMarked = async (date) => {
  const key = `autoAbsent:${date}`;
  const claim = await systemSettingData.claimRun({
    key,
    staleBefore: new Date(Date.now() - STALE_CLAIM_MINUTES * 60 * 1000),
  });
  if (!claim) return { date, status: "already-done" };

  let state = "failed";
  try {
    // Holidays and weekly offs are never absent days.
    const offDay = await calendarService.dayOff(date);
    if (offDay) {
      state = "sent";
      return { date, status: "off-day", offDay };
    }

    const { endHour } = attendanceService.checkInWindow();
    const cutoff = DateTime.fromISO(date, { zone: TIMEZONE }).set({ hour: endHour }).toJSDate();

    const [accounted, ...byRole] = await Promise.all([
      attendanceData.listAccountedUserIds(date),
      ...ROLES.map((role) => userData.listActiveByRole(role)),
    ]);

    const now = new Date();
    const docs = byRole
      .flat()
      // Accounts created after the window closed never had a chance to check in.
      .filter((u) => !accounted.has(String(u._id)) && u.createdAt < cutoff)
      .map((u) => ({
        userId: String(u._id),
        userRole: u.role,
        userName: u.name,
        userPhone: u.phoneNumber,
        date,
        currentStatus: "absent",
        absentSource: "auto",
        markedAbsentAt: now,
        sessions: [],
      }));

    const marked = await attendanceData.insertManyIgnoringDuplicates(docs);
    state = "sent";
    if (marked > 0) console.log(`🗓️  Auto-absent ${date}: marked ${marked} user(s)`);
    return { date, status: "done", marked };
  } finally {
    await systemSettingData.finishRun({ key, state });
  }
};

/**
 * First day this job ran. Catch-up never reaches before it, so the first
 * deploy doesn't mark everyone absent for a day the rule didn't exist yet.
 */
const liveSince = async (today) => {
  const key = "autoAbsent:since";
  const setting = await systemSettingData.findByKey({ key });
  if (setting?.stringValue) return setting.stringValue;
  await systemSettingData.upsert({ key, set: { stringValue: today } });
  return today;
};

/**
 * Today once its window has closed, plus the past CATCH_UP_DAYS in case the
 * server slept through them (a quiet weekend). Finished days cost one read.
 */
const runScheduled = async () => {
  const now = DateTime.now().setZone(TIMEZONE);
  const { endHour } = attendanceService.checkInWindow(now);
  const since = await liveSince(now.toISODate()).catch(() => now.toISODate());
  const dates = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const date = now.minus({ days: back }).toISODate();
    if (date >= since) dates.push(date);
  }
  if (now.hour >= endHour) dates.push(now.toISODate());

  const results = [];
  for (const date of dates) {
    try {
      const done = await systemSettingData.findByKey({ key: `autoAbsent:${date}`, select: "stringValue" });
      if (done?.stringValue === "sent") continue;
      results.push(await ensureMarked(date));
    } catch (error) {
      console.error(`Auto-absent ${date} failed:`, error);
      results.push({ date, status: "error" });
    }
  }
  return results;
};

let lastNudge = 0;

/**
 * Fire-and-forget run from attendance reads, so absents appear as soon as
 * anyone looks, even if the server woke before the window closed and the
 * 30-min tick hasn't come round yet. Throttled per process.
 */
const nudge = () => {
  if (Date.now() - lastNudge < NUDGE_THROTTLE_MS) return;
  lastNudge = Date.now();
  runScheduled().catch((error) => console.error("Auto-absent nudge failed:", error));
};

export const autoAbsentService = { ensureMarked, runScheduled, nudge };

export const startAutoAbsentScheduler = () => {
  runScheduled();
  setInterval(runScheduled, CATCH_UP_INTERVAL_MS).unref();
  console.log("🗓️  Auto-absent: check every 30 min");
};
