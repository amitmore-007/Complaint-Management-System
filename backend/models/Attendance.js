import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['work', 'break'], required: true },
    startTime: { type: Date, required: true },
    endTime: { type: Date, default: null },
  },
  { _id: false }
);

// A request to be counted present on a day the check-in window was missed.
const requestSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['pending', 'approved', 'rejected'], required: true },
    reason: { type: String, trim: true, maxlength: 300, default: null },
    requestedAt: { type: Date, required: true },
    reviewedBy: { type: String, default: null },
    reviewedByName: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: null },
  },
  { _id: false }
);

/**
 * Work beyond the daily limit, raised at check-out. Until an admin approves
 * it, only the limit counts; `workSeconds` is the total that was reviewed, so
 * more work later the same day (split shift) asks again.
 */
const overtimeSchema = new mongoose.Schema(
  {
    status: { type: String, enum: ['pending', 'approved', 'rejected'], required: true },
    workSeconds: { type: Number, required: true },
    thresholdSeconds: { type: Number, required: true },
    requestedAt: { type: Date, required: true },
    reviewedBy: { type: String, default: null },
    reviewedByName: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: null },
  },
  { _id: false }
);

const attendanceSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    userRole: { type: String, enum: ['admin', 'technician', 'client'], required: true },
    userName: { type: String, required: true },
    userPhone: { type: String, required: true },

    date: { type: String, required: true }, // "YYYY-MM-DD"

    checkInTime: { type: Date },
    checkOutTime: { type: Date },

    currentStatus: {
      type: String,
      // present: approved by an admin, but no work session clocked yet.
      enum: ['working', 'on_break', 'checked_out', 'absent', 'present'],
      default: 'working',
    },
    absentReason: { type: String, trim: true, maxlength: 200, default: null },
    // self: user marked it; auto: missed the check-in window.
    // null must be listed: approving or checking in clears it explicitly.
    absentSource: { type: String, enum: ['self', 'auto', null], default: null },
    markedAbsentAt: { type: Date, default: null },
    request: { type: requestSchema, default: null },
    overtime: { type: overtimeSchema, default: null },
    currentSessionStart: { type: Date, default: null },

    sessions: [sessionSchema],

    totalWorkSeconds: { type: Number, default: 0 },
    totalBreakSeconds: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// one record per user per day
attendanceSchema.index({ userId: 1, date: 1 }, { unique: true });
attendanceSchema.index({ 'request.status': 1, date: -1 });
attendanceSchema.index({ 'overtime.status': 1, date: -1 });

export default mongoose.model('Attendance', attendanceSchema);
