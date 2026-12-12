import jwt from "jsonwebtoken";
import { DateTime } from "luxon";

import { attendanceData } from "../data/attendanceData.js";
import { userData } from "../data/userData.js";
import { calendarService } from "./calendarService.js";
import { createHttpError } from "../utils/httpError.js";
import { portalHashPin } from "../utils/portalPin.js";

const TIMEZONE = "Asia/Kolkata";

// IST, so "today" flips at midnight in India rather than UTC.
const todayDate = () => DateTime.now().setZone(TIMEZONE).toFormat("yyyy-MM-dd");

const envHour = (name, fallback) => {
  const hour = parseInt(process.env[name], 10);
  return Number.isInteger(hour) && hour >= 0 && hour <= 24 ? hour : fallback;
};

/**
 * The daily IST window for a first check-in. Outside it the user is absent
 * unless an admin approves a request. Read per call so env changes apply on
 * restart without a code change.
 */
const checkInWindow = (now = DateTime.now().setZone(TIMEZONE)) => {
  const startHour = envHour("ATTENDANCE_WINDOW_START_HOUR", 10);
  const endHour = envHour("ATTENDANCE_WINDOW_END_HOUR", 12);
  const phase = now.hour < startHour ? "before" : now.hour < endHour ? "open" : "closed";
  const label = (hour) =>
    DateTime.fromObject({ hour: hour % 24 }, { zone: TIMEZONE }).toFormat("h a");

  return {
    phase,
    isOpen: phase === "open",
    startHour,
    endHour,
    opensAt: label(startHour),
    closesAt: label(endHour),
  };
};

/**
 * Today's window, with off days applied: on a holiday or weekly off check-in
 * is open all day and nobody needs a request.
 */
const todayWindow = async () => {
  const window = checkInWindow();
  const offDay = await calendarService.dayOff(todayDate());
  return offDay ? { ...window, phase: "off_day", isOpen: true, offDay } : window;
};

const windowClosedError = (window) =>
  createHttpError(
    403,
    window.phase === "before"
      ? `Check-in opens at ${window.opensAt}. To be marked present outside ${window.opensAt}–${window.closesAt}, send a request to admin.`
      : `Check-in closed at ${window.closesAt}. Send a request to admin to be marked present.`,
  );

const trimmed = (value, max) =>
  typeof value === "string" ? value.trim().slice(0, max) || null : null;

const secondsSince = (date) =>
  Math.floor((Date.now() - new Date(date).getTime()) / 1000);

// DocumentArray on older Node lacks findLast.
const findLast = (arr, predicate) => {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (predicate(arr[i])) return arr[i];
  }
  return undefined;
};

/** Close the open session and bank its elapsed time. */
const closeOpenSession = (record, now, onlyType = null) => {
  const open = findLast(
    record.sessions,
    (s) => !s.endTime && (!onlyType || s.type === onlyType),
  );
  if (!open) return;

  open.endTime = now;
  if (open.type === "work") {
    record.totalWorkSeconds += secondsSince(open.startTime);
  } else {
    record.totalBreakSeconds += secondsSince(open.startTime);
  }
};

/**
 * A break this long was really the end of the shift: people press Start Break
 * instead of Check Out, then End Break or Check Out the next morning.
 */
const STALE_BREAK_HOURS = 4;

const isStaleBreak = (session, now) =>
  session?.type === "break" &&
  !session.endTime &&
  now.getTime() - new Date(session.startTime).getTime() >= STALE_BREAK_HOURS * 3600 * 1000;

/**
 * End the shift where the stale break began. The break is closed at its own
 * start, so the night is counted as neither work nor break.
 */
const closeShiftAtBreakStart = (record, openBreak) => {
  openBreak.endTime = openBreak.startTime;
  record.currentStatus = "checked_out";
  record.currentSessionStart = null;
  record.checkOutTime = openBreak.startTime;
  record.markModified("sessions");
};

const fmtIst = (date) =>
  DateTime.fromJSDate(new Date(date)).setZone(TIMEZONE).toFormat("d LLL, h:mm a");

/**
 * Daily work limit. Anything above it at check-out needs an admin's approval
 * before it counts. Read per call, like the check-in window.
 */
const overtimeThresholdSeconds = () => {
  const hours = parseFloat(process.env.ATTENDANCE_OVERTIME_HOURS);
  return Math.round(
    (Number.isFinite(hours) && hours > 0 && hours <= 24 ? hours : 8) * 3600,
  );
};

/**
 * Work time that counts for the day: capped at the limit, unless an admin
 * approved the overtime — and then only up to the total they reviewed.
 */
const countedWorkSeconds = (record) => {
  const total = record.totalWorkSeconds || 0;
  const overtime = record.overtime;
  if (overtime?.status === "approved") return Math.min(total, overtime.workSeconds);
  return Math.min(total, overtime?.thresholdSeconds ?? overtimeThresholdSeconds());
};

/** Raise (or re-raise) an overtime review when a check-out passes the limit. */
const flagOvertime = (record, now) => {
  const thresholdSeconds = overtimeThresholdSeconds();
  const workSeconds = record.totalWorkSeconds || 0;
  if (workSeconds <= thresholdSeconds) return;
  // Already raised for exactly this total; nothing new for an admin to see.
  if (record.overtime?.workSeconds === workSeconds) return;

  record.overtime = {
    status: "pending",
    workSeconds,
    thresholdSeconds,
    requestedAt: now,
    reviewedBy: null,
    reviewedByName: null,
    reviewedAt: null,
    rejectionReason: null,
  };
};

/** Plain records for the read APIs: off-day info plus the counted hours. */
const annotate = async (records) =>
  (await calendarService.annotate(records)).map((r) => ({
    ...r,
    countedWorkSeconds: countedWorkSeconds(r),
  }));

export const attendanceService = {
  todayDate,
  checkInWindow,
  todayWindow,
  overtimeThresholdSeconds,
  countedWorkSeconds,

  /**
   * The first check-in of the day must fall inside the window. Once the day
   * counts (checked in, or approved by an admin) later check-ins — split
   * shifts — are free at any hour.
   */
  checkIn: async ({ id: userId, role: userRole, name: userName, phoneNumber: userPhone }) => {
    const date = todayDate();

    // One open session at a time, including across a night-shift boundary.
    const active = await attendanceData.findActive(userId);
    if (active) {
      throw createHttpError(
        400,
        active.date === date
          ? "You are already checked in."
          : "You have an active session from a previous shift. Please check out first.",
      );
    }

    const now = new Date();
    const todayRecord = await attendanceData.findByUserAndDate({ userId, date });
    const window = await todayWindow();

    if ((!todayRecord || todayRecord.currentStatus === "absent") && !window.isOpen) {
      throw windowClosedError(window);
    }

    // Split shift: re-open today's closed record rather than creating a second.
    // An absent record turns into a normal working day if the user shows up in
    // the window; a request still waiting on an admin is no longer needed.
    if (todayRecord) {
      if (todayRecord.currentStatus === "absent") {
        todayRecord.absentReason = null;
        todayRecord.absentSource = null;
        todayRecord.markedAbsentAt = null;
        if (todayRecord.request?.status === "pending") todayRecord.request = null;
      }
      if (!todayRecord.checkInTime) todayRecord.checkInTime = now;
      todayRecord.currentStatus = "working";
      todayRecord.currentSessionStart = now;
      todayRecord.checkOutTime = null;
      todayRecord.sessions.push({ type: "work", startTime: now });
      todayRecord.markModified("sessions");
      await attendanceData.save(todayRecord);

      return { record: todayRecord, created: false };
    }

    const record = await attendanceData.create({
      userId: String(userId),
      userRole,
      userName,
      userPhone,
      date,
      checkInTime: now,
      currentStatus: "working",
      currentSessionStart: now,
      sessions: [{ type: "work", startTime: now }],
    });

    return { record, created: true };
  },

  /** Only before any check-in today; a later check-in clears the absence. */
  markAbsent: async (
    { id: userId, role: userRole, name: userName, phoneNumber: userPhone },
    reason,
  ) => {
    const date = todayDate();
    const absentReason = trimmed(reason, 200);

    if (await attendanceData.findActive(userId)) {
      throw createHttpError(400, "You are checked in. Please check out first.");
    }

    const todayRecord = await attendanceData.findByUserAndDate({ userId, date });
    if (todayRecord) {
      throw createHttpError(
        400,
        todayRecord.currentStatus === "absent"
          ? "You are already marked absent today."
          : "You have already checked in today.",
      );
    }

    return attendanceData.create({
      userId: String(userId),
      userRole,
      userName,
      userPhone,
      date,
      currentStatus: "absent",
      absentReason,
      absentSource: "self",
      markedAbsentAt: new Date(),
      sessions: [],
    });
  },

  /**
   * Ask an admin to count today as present, for a user who can't check in
   * because the window is shut. Raising it makes the day absent until an admin
   * approves. One request per day; a rejection is final.
   */
  requestAttendance: async (
    { id: userId, role: userRole, name: userName, phoneNumber: userPhone },
    reason,
  ) => {
    const date = todayDate();
    const window = await todayWindow();

    if (window.isOpen) {
      throw createHttpError(400, "Check-in is open now. Please check in directly.");
    }

    const request = { status: "pending", reason: trimmed(reason, 300), requestedAt: new Date() };
    let todayRecord = await attendanceData.findByUserAndDate({ userId, date });

    if (!todayRecord) {
      try {
        return await attendanceData.create({
          userId: String(userId),
          userRole,
          userName,
          userPhone,
          date,
          currentStatus: "absent",
          absentSource: "auto",
          markedAbsentAt: new Date(),
          sessions: [],
          request,
        });
      } catch (error) {
        // The auto-absent job wrote today's record first; attach to that one.
        if (error?.code !== 11000) throw error;
        todayRecord = await attendanceData.findByUserAndDate({ userId, date });
      }
    }

    if (todayRecord.currentStatus !== "absent") {
      throw createHttpError(400, "Your attendance for today is already recorded.");
    }
    if (todayRecord.request?.status === "pending") {
      throw createHttpError(400, "Your request is already waiting for admin approval.");
    }
    if (todayRecord.request?.status === "rejected") {
      throw createHttpError(400, "Your request for today was rejected.");
    }

    todayRecord.request = request;
    await attendanceData.save(todayRecord);
    return todayRecord;
  },

  listRequests: ({ status, from, to }) =>
    attendanceData.listRequests({
      status: ["pending", "approved", "rejected"].includes(status) ? status : undefined,
      from,
      to,
    }),

  /**
   * Approve: the day counts as present and check-in unlocks so hours can still
   * be tracked. Reject: the day stays absent, with the reason shown to the
   * user. Admins can't review their own request.
   */
  reviewRequest: async ({ recordId, action, rejectionReason, reviewer }) => {
    if (!["approve", "reject"].includes(action)) {
      throw createHttpError(400, "action must be approve or reject");
    }

    const record = await attendanceData.findById(recordId).catch(() => null);
    if (!record?.request) throw createHttpError(404, "Request not found.");
    if (record.request.status !== "pending" || record.currentStatus !== "absent") {
      throw createHttpError(409, "This request has already been handled.");
    }
    if (record.userId === String(reviewer.id)) {
      throw createHttpError(403, "Another admin must review your own request.");
    }

    const now = new Date();
    record.request.reviewedBy = String(reviewer.id);
    record.request.reviewedByName = reviewer.name;
    record.request.reviewedAt = now;

    if (action === "approve") {
      record.request.status = "approved";
      record.currentStatus = "present";
      record.absentReason = null;
      record.absentSource = null;
      record.markedAbsentAt = null;
    } else {
      record.request.status = "rejected";
      record.request.rejectionReason = trimmed(rejectionReason, 300);
    }
    record.markModified("request");

    await attendanceData.save(record);
    return record;
  },

  startBreak: async (userId) => {
    const record = await attendanceData.findActive(userId);
    if (!record) throw createHttpError(400, "You have not checked in today.");
    if (record.currentStatus !== "working") {
      throw createHttpError(400, "You are already on a break.");
    }

    const now = new Date();
    closeOpenSession(record, now, "work");

    record.sessions.push({ type: "break", startTime: now });
    record.currentStatus = "on_break";
    record.currentSessionStart = now;
    record.markModified("sessions");

    await attendanceData.save(record);
    return record;
  },

  /**
   * Takes the full user: a break left running from an earlier day closes that
   * shift and checks the user in for today instead, so today gets its own
   * record (and is not marked absent) rather than extending yesterday's.
   */
  endBreak: async (user) => {
    const record = await attendanceData.findActive(user.id);
    if (!record || record.currentStatus !== "on_break") {
      throw createHttpError(400, "You are not on a break.");
    }

    const now = new Date();
    const openBreak = findLast(record.sessions, (s) => s.type === "break" && !s.endTime);

    if (record.date !== todayDate() && isStaleBreak(openBreak, now)) {
      const breakStart = openBreak.startTime;
      closeShiftAtBreakStart(record, openBreak);
      flagOvertime(record, now);
      await attendanceData.save(record);

      try {
        const { record: today } = await attendanceService.checkIn(user);
        return today;
      } catch (error) {
        throw createHttpError(
          error.statusCode ?? 500,
          `Your break from ${fmtIst(breakStart)} was still running, so that shift was closed when the break began. ${error.message}`,
        );
      }
    }

    closeOpenSession(record, now, "break");

    record.sessions.push({ type: "work", startTime: now });
    record.currentStatus = "working";
    record.currentSessionStart = now;
    record.markModified("sessions");

    await attendanceData.save(record);
    return record;
  },

  checkOut: async (userId) => {
    const record = await attendanceData.findActive(userId);
    if (!record) throw createHttpError(400, "You have not checked in today.");

    const now = new Date();
    const openBreak = findLast(record.sessions, (s) => s.type === "break" && !s.endTime);

    // Checking out after a very long break: the shift really ended when the
    // break began, so the hours since count as neither work nor break.
    if (isStaleBreak(openBreak, now)) {
      closeShiftAtBreakStart(record, openBreak);
    } else {
      closeOpenSession(record, now);
      record.currentStatus = "checked_out";
      record.currentSessionStart = null;
      record.checkOutTime = now;
      record.markModified("sessions");
    }
    flagOvertime(record, now);

    await attendanceData.save(record);
    return record;
  },

  listOvertime: async ({ status, from, to }) =>
    annotate(
      await attendanceData.listOvertime({
        status: ["pending", "approved", "rejected"].includes(status) ? status : undefined,
        from,
        to,
      }),
    ),

  /**
   * Approve: the reviewed total counts. Reject: only the limit counts, with
   * the reason shown to the user. Admins can't review their own overtime.
   * The write is conditional on the total the admin saw, so a check-out that
   * lands meanwhile (and re-raises the review) is never approved unseen.
   */
  reviewOvertime: async ({ recordId, action, rejectionReason, reviewer }) => {
    if (!["approve", "reject"].includes(action)) {
      throw createHttpError(400, "action must be approve or reject");
    }

    const record = await attendanceData.findById(recordId).catch(() => null);
    if (!record?.overtime) throw createHttpError(404, "Overtime request not found.");
    if (record.overtime.status !== "pending") {
      throw createHttpError(409, "This overtime has already been reviewed.");
    }
    if (record.userId === String(reviewer.id)) {
      throw createHttpError(403, "Another admin must review your own overtime.");
    }

    const updated = await attendanceData.reviewOvertime({
      id: record._id,
      workSeconds: record.overtime.workSeconds,
      set: {
        "overtime.status": action === "approve" ? "approved" : "rejected",
        "overtime.reviewedBy": String(reviewer.id),
        "overtime.reviewedByName": reviewer.name ?? null,
        "overtime.reviewedAt": new Date(),
        "overtime.rejectionReason":
          action === "reject" ? trimmed(rejectionReason, 300) : null,
      },
    });
    if (!updated) {
      throw createHttpError(409, "This overtime changed meanwhile. Refresh and review again.");
    }

    return (await annotate([updated]))[0];
  },

  /** Today's record, falling back to any still-open night-shift session. */
  getToday: async (userId) => {
    const record =
      (await attendanceData.findByUserAndDate({ userId, date: todayDate() })) ||
      (await attendanceData.findActive(userId));
    return record ? (await annotate([record]))[0] : null;
  },

  getHistory: async ({ userId, limit }) =>
    annotate(
      await attendanceData.listForUser({
        userId,
        limit: Math.min(parseInt(limit, 10) || 30, 90),
      }),
    ),

  getSummary: async (date) => {
    const day = date || todayDate();
    const [records, offDay] = await Promise.all([
      attendanceData.listByDate(day),
      calendarService.dayOff(day),
    ]);

    const [activeAdmins, activeTechnicians] = await Promise.all([
      userData.count({ role: "admin", isActive: true }),
      userData.count({ role: "technician", isActive: true }),
    ]);

    const totalActive = activeAdmins + activeTechnicians;
    const absent = records.filter((r) => r.currentStatus === "absent").length;
    const totalCheckedIn = records.length - absent;

    return {
      working: records.filter((r) => r.currentStatus === "working").length,
      on_break: records.filter((r) => r.currentStatus === "on_break").length,
      checked_out: records.filter((r) => r.currentStatus === "checked_out").length,
      present: records.filter((r) => r.currentStatus === "present").length,
      absent,
      pending_requests: records.filter((r) => r.request?.status === "pending").length,
      total_checked_in: totalCheckedIn,
      // Absent users have answered for the day, so they are not "not checked in".
      not_checked_in: Math.max(0, totalActive - records.length),
      total_active: totalActive,
      off_day: offDay,
    };
  },

  /** from/to takes priority over a single `date` when both are supplied. */
  listAll: async ({ date, userRole, userId, from, to }) => {
    const filter = {};

    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = to;
    } else if (date) {
      filter.date = date;
    }

    if (userRole) filter.userRole = userRole;
    if (userId) filter.userId = userId;

    return annotate(await attendanceData.list(filter));
  },

  getCalendar: () => calendarService.getCalendar(),

  saveCalendar: ({ weeklyOff, holidays, admin }) =>
    calendarService.saveCalendar({ weeklyOff, holidays, adminId: admin?.id }),

  // ---- portal (link + PIN, no login) ----

  verifyPortalPin: async ({ token, pin }) => {
    if (!pin || !/^\d{4}$/.test(pin)) {
      throw createHttpError(400, "PIN must be exactly 4 digits.");
    }

    const user = await userData.findByAttendanceToken(token);
    if (!user) throw createHttpError(404, "Invalid or expired link.");

    if (!user.isActive) {
      throw createHttpError(403, "Your account is inactive. Contact admin.");
    }
    if (!user.attendancePin) {
      throw createHttpError(400, "PIN not configured. Contact admin.");
    }
    if (portalHashPin(pin, token) !== user.attendancePin) {
      throw createHttpError(401, "Incorrect PIN.");
    }

    const sessionToken = jwt.sign(
      { userId: String(user._id), role: user.role, scope: "attendance-portal" },
      process.env.JWT_SECRET,
      { expiresIn: "8h" },
    );

    return { sessionToken, user: { name: user.name, role: user.role } };
  },
};
