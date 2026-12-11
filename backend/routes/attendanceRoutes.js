import express from 'express';
import {
  checkIn,
  markAbsent,
  requestAttendance,
  listRequests,
  reviewRequest,
  listOvertime,
  reviewOvertime,
  getCalendar,
  saveCalendar,
  startBreak,
  endBreak,
  checkOut,
  getToday,
  getHistory,
  getSummary,
  listAll,
  verifyPortalPin,
  getPortalStatus,
  createPortalRecord,
} from '../controllers/attendanceController.js';
import { authenticateAny, authenticateAdmin, authenticatePortal } from '../middleware/roleAuth.js';

const router = express.Router();

// any authenticated user
router.post('/check-in', authenticateAny, checkIn);
router.post('/absent', authenticateAny, markAbsent);
router.post('/request', authenticateAny, requestAttendance);
router.post('/break/start', authenticateAny, startBreak);
router.post('/break/end', authenticateAny, endBreak);
router.post('/check-out', authenticateAny, checkOut);
router.get('/today', authenticateAny, getToday);
router.get('/history', authenticateAny, getHistory);
router.get('/calendar', authenticateAny, getCalendar);

// admin only
router.get('/summary', authenticateAdmin, getSummary);
router.get('/requests', authenticateAdmin, listRequests);
router.patch('/requests/:id', authenticateAdmin, reviewRequest);
router.get('/overtime', authenticateAdmin, listOvertime);
router.patch('/overtime/:id', authenticateAdmin, reviewOvertime);
router.put('/calendar', authenticateAdmin, saveCalendar);
router.get('/', authenticateAdmin, listAll);

// portal (token-link based, no login required)
router.post('/portal/:token/session', verifyPortalPin);
router.get('/portal/:token/status', authenticatePortal, getPortalStatus);
router.post('/portal/:token/record', authenticatePortal, createPortalRecord);

export default router;
