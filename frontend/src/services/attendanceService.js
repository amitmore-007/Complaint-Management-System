import api from '../lib/axios';
import { endpoints } from '../api/endpoints';

export const attendanceService = {
  checkIn: async () => {
    const { data } = await api.post(endpoints.attendance.checkIn);
    return data.attendance;
  },

  markAbsent: async (reason) => {
    const { data } = await api.post(endpoints.attendance.absent, { reason });
    return data.attendance;
  },

  requestAttendance: async (reason) => {
    const { data } = await api.post(endpoints.attendance.request, { reason });
    return data.attendance;
  },

  listRequests: async (params = {}) => {
    const { data } = await api.get(endpoints.attendance.requests, { params });
    return data.records;
  },

  reviewRequest: async ({ id, action, reason }) => {
    const { data } = await api.patch(endpoints.attendance.reviewRequest(id), { action, reason });
    return data.attendance;
  },

  listOvertime: async (params = {}) => {
    const { data } = await api.get(endpoints.attendance.overtime, { params });
    return data.records;
  },

  reviewOvertime: async ({ id, action, reason }) => {
    const { data } = await api.patch(endpoints.attendance.reviewOvertime(id), { action, reason });
    return data.attendance;
  },

  getCalendar: async () => {
    const { data } = await api.get(endpoints.attendance.calendar);
    return data.calendar;
  },

  saveCalendar: async ({ weeklyOff, holidays }) => {
    const { data } = await api.put(endpoints.attendance.calendar, { weeklyOff, holidays });
    return data.calendar;
  },

  startBreak: async () => {
    const { data } = await api.post(endpoints.attendance.breakStart);
    return data.attendance;
  },

  endBreak: async () => {
    const { data } = await api.post(endpoints.attendance.breakEnd);
    return data.attendance;
  },

  checkOut: async () => {
    const { data } = await api.post(endpoints.attendance.checkOut);
    return data.attendance;
  },

  /** Today's record plus the server's view of the check-in window. */
  getToday: async () => {
    const { data } = await api.get(endpoints.attendance.today);
    return { attendance: data.attendance, checkInWindow: data.checkInWindow };
  },

  listAll: async (params = {}) => {
    const { data } = await api.get(endpoints.attendance.all, { params });
    return data.records;
  },

  getHistory: async (limit = 30) => {
    const { data } = await api.get(endpoints.attendance.history, { params: { limit } });
    return data.records;
  },

  getSummary: async (date) => {
    const { data } = await api.get(endpoints.attendance.summary, { params: date ? { date } : {} });
    return data.summary;
  },
};
