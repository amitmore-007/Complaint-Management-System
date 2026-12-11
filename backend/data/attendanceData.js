import Attendance from "../models/Attendance.js";

export const attendanceData = {
  findByUserAndDate: ({ userId, date }) =>
    Attendance.findOne({ userId: String(userId), date }),

  /**
   * The user's open session regardless of date — covers night shifts where
   * check-in and check-out straddle midnight.
   */
  findActive: (userId) =>
    Attendance.findOne({
      userId: String(userId),
      currentStatus: { $nin: ["checked_out", "absent", "present"] },
    }),

  findById: (id) => Attendance.findById(id),

  /** userIds with any record on `date`, or an open session from any date. */
  listAccountedUserIds: async (date) => {
    const [onDate, open] = await Promise.all([
      Attendance.distinct("userId", { date }),
      Attendance.distinct("userId", { currentStatus: { $in: ["working", "on_break"] } }),
    ]);
    return new Set([...onDate, ...open]);
  },

  /** Unordered so a record created meanwhile (unique userId+date) skips, not aborts. */
  insertManyIgnoringDuplicates: async (docs) => {
    if (docs.length === 0) return 0;
    try {
      const inserted = await Attendance.insertMany(docs, { ordered: false });
      return inserted.length;
    } catch (error) {
      if (error?.code === 11000 || error?.writeErrors) {
        return error.insertedDocs?.length ?? 0;
      }
      throw error;
    }
  },

  /** System-marked absents nobody has asked to overturn. */
  listAutoAbsentBetween: ({ from, to }) =>
    Attendance.find({
      date: { $gte: from, $lte: to },
      currentStatus: "absent",
      absentSource: "auto",
      request: null,
    }).select("_id date"),

  deleteByIds: (ids) =>
    ids.length ? Attendance.deleteMany({ _id: { $in: ids } }) : null,

  listRequests: ({ status, from, to }) => {
    const filter = { request: { $ne: null } };
    if (status) filter["request.status"] = status;
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = to;
    }
    return Attendance.find(filter).sort({ "request.requestedAt": -1 }).limit(200);
  },

  listOvertime: ({ status, from, to }) => {
    const filter = { overtime: { $ne: null } };
    if (status) filter["overtime.status"] = status;
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = to;
    }
    return Attendance.find(filter).sort({ "overtime.requestedAt": -1 }).limit(200);
  },

  /** Technician records with `date` (YYYY-MM-DD) in [from, to], for reports. */
  listTechniciansBetween: ({ from, to }) =>
    Attendance.find({
      userRole: "technician",
      date: { $gte: from, $lte: to },
    })
      .select("userId userName date currentStatus sessions totalWorkSeconds overtime")
      .lean(),

  /** Review only the overtime the admin actually saw; null if it changed. */
  reviewOvertime: ({ id, workSeconds, set }) =>
    Attendance.findOneAndUpdate(
      { _id: id, "overtime.status": "pending", "overtime.workSeconds": workSeconds },
      { $set: set },
      { new: true },
    ),

  listForUser: ({ userId, limit }) =>
    Attendance.find({ userId: String(userId) }).sort({ date: -1 }).limit(limit),

  listByDate: (date) => Attendance.find({ date }),

  list: (filter = {}) =>
    Attendance.find(filter).sort({ date: -1, checkInTime: -1 }),

  create: (data) => Attendance.create(data),

  save: (record) => record.save(),
};
