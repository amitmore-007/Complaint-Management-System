import mongoose from 'mongoose';

// A company holiday: nobody is marked absent, and check-in is open all day.
const holidaySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true }, // "YYYY-MM-DD" (IST)
    name: { type: String, trim: true, maxlength: 80, default: null },
    createdBy: { type: String, default: null },
  },
  { timestamps: true }
);

export default mongoose.model('Holiday', holidaySchema);
