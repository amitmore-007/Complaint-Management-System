import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { attendanceService } from '../services/attendanceService';

export const attendanceKeys = {
  today: () => ['attendance', 'today'],
  history: () => ['attendance', 'history'],
  summary: (date) => ['attendance', 'summary', date],
  all: (params = {}) => ['attendance', 'all', params],
  requests: (params = {}) => ['attendance', 'requests', params],
  overtime: (params = {}) => ['attendance', 'overtime', params],
  calendar: () => ['attendance', 'calendar'],
};

export const useAttendanceCalendar = (options = {}) => {
  return useQuery({
    queryKey: attendanceKeys.calendar(),
    queryFn: attendanceService.getCalendar,
    staleTime: 5 * 60_000,
    ...options,
  });
};

// Refetched each minute so the window opening/closing shows without a reload.
export const useTodayAttendance = () => {
  return useQuery({
    queryKey: attendanceKeys.today(),
    queryFn: attendanceService.getToday,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: 60_000,
  });
};

export const useAttendanceRequests = (params = {}, options = {}) => {
  return useQuery({
    queryKey: attendanceKeys.requests(params),
    queryFn: () => attendanceService.listRequests(params),
    staleTime: 0,
    ...options,
  });
};

export const useOvertimeRequests = (params = {}, options = {}) => {
  return useQuery({
    queryKey: attendanceKeys.overtime(params),
    queryFn: () => attendanceService.listOvertime(params),
    staleTime: 0,
    ...options,
  });
};

export const useAttendanceHistory = (limit = 30) => {
  return useQuery({
    queryKey: attendanceKeys.history(),
    queryFn: () => attendanceService.getHistory(limit),
    staleTime: 60_000,
  });
};

export const useAttendanceSummary = (date) => {
  return useQuery({
    queryKey: attendanceKeys.summary(date),
    queryFn: () => attendanceService.getSummary(date),
    staleTime: 0,
    refetchInterval: 60_000,
  });
};

// refetchInterval optional — only the management page passes it
export const useAllAttendance = (params = {}, options = {}) => {
  return useQuery({
    queryKey: attendanceKeys.all(params),
    queryFn: () => attendanceService.listAll(params),
    staleTime: 0,
    ...options,
  });
};

const useMutateAttendance = (mutationFn) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: attendanceKeys.today() });
      queryClient.invalidateQueries({ queryKey: attendanceKeys.history() });
      queryClient.invalidateQueries({ queryKey: ['attendance', 'all'] });
      queryClient.invalidateQueries({ queryKey: ['attendance', 'summary'] });
      queryClient.invalidateQueries({ queryKey: ['attendance', 'requests'] });
      queryClient.invalidateQueries({ queryKey: ['attendance', 'overtime'] });
      queryClient.invalidateQueries({ queryKey: ['attendance', 'calendar'] });
      // Counted hours feed the productivity report.
      queryClient.invalidateQueries({ queryKey: ['stats', 'technicians', 'productivity'] });
    },
  });
};

export const useCheckIn = () => useMutateAttendance(attendanceService.checkIn);
export const useMarkAbsent = () => useMutateAttendance(attendanceService.markAbsent);
export const useRequestAttendance = () => useMutateAttendance(attendanceService.requestAttendance);
export const useReviewRequest = () => useMutateAttendance(attendanceService.reviewRequest);
export const useReviewOvertime = () => useMutateAttendance(attendanceService.reviewOvertime);
export const useSaveCalendar = () => useMutateAttendance(attendanceService.saveCalendar);
export const useStartBreak =() => useMutateAttendance(attendanceService.startBreak);
export const useEndBreak = () => useMutateAttendance(attendanceService.endBreak);
export const useCheckOut = () => useMutateAttendance(attendanceService.checkOut);
