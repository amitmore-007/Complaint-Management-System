import Holiday from "../models/Holiday.js";

export const holidayData = {
  findByDate: (date) => Holiday.findOne({ date }),

  listAll: () => Holiday.find({}).sort({ date: 1 }),

  listBetween: ({ from, to }) =>
    Holiday.find({ date: { $gte: from, $lte: to } }).sort({ date: 1 }),

  deleteDates: (dates) =>
    dates.length ? Holiday.deleteMany({ date: { $in: dates } }) : null,

  upsertMany: (holidays, createdBy) =>
    holidays.length
      ? Holiday.bulkWrite(
          holidays.map(({ date, name }) => ({
            updateOne: {
              filter: { date },
              update: { $set: { name }, $setOnInsert: { createdBy } },
              upsert: true,
            },
          })),
        )
      : null,
};
