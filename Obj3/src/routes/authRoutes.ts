import { Router, Response } from 'express';
import { queryAll, queryOne } from '../db/database.js';
import {
  AuthenticatedRequest,
  requireAuth,
  requireFacultyOrLeadership,
} from '../middleware/authMiddleware.js';
import { MentorRecordDB, StudentRecordDB } from '../models/types.js';

export const authRouter = Router();

/**
 * Returns current authenticated profile (verified via Supabase JWT & PostgreSQL).
 */
authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.userRole !== 'student') {
      const mentor = queryOne<MentorRecordDB>('SELECT * FROM mentors LIMIT 1');
      res.json({
        role: req.userRole,
        userId: req.userId,
        email: req.userEmail,
        department: req.userDept || null,
        profile: mentor || {
          id: req.userId,
          name: 'Placement Cell Lead',
          email: req.userEmail || 'placement@nec.edu.in',
          role: req.userRole,
        },
      });
      return;
    }

    const student =
      req.student ||
      queryOne<StudentRecordDB>('SELECT * FROM students WHERE id = ?', [req.userId!]);

    res.json({
      role: 'student',
      userId: req.userId,
      email: req.userEmail,
      profile: student || null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Returns batch roster strictly to verified faculty / HOD / Principal / Super Admin.
 */
authRouter.get('/students', requireFacultyOrLeadership, (_req: AuthenticatedRequest, res: Response) => {
  try {
    const students = queryAll<StudentRecordDB>('SELECT * FROM students ORDER BY roll_no ASC');
    res.json({ students });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
