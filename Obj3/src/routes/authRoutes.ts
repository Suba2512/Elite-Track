import { Router, Response } from 'express';
import { queryAll, queryOne } from '../db/database.js';
import {
  AuthenticatedRequest,
  normalizeDepartmentKey,
  requireAuth,
  requireFacultyOrLeadership,
} from '../middleware/authMiddleware.js';
import { MentorRecordDB, StudentRecordDB } from '../models/types.js';

export const authRouter = Router();

interface SafeStudentRosterRow {
  id: string;
  name: string;
  roll_no: string;
  department: string;
  avatar_url: string;
  active_status: string;
  created_at: string;
}

const SAFE_STUDENT_ROSTER_COLUMNS =
  'id, name, roll_no, department, avatar_url, active_status, created_at';

const GENERAL_OVERSIGHT_DEPTS = new Set([
  'elitesquad',
  'elitesquadoverview',
  'placement',
  'placementtraining',
  'placementandtraining',
  'general',
  'administration',
]);

/**
 * Returns current authenticated profile (verified via Supabase JWT & PostgreSQL).
 */
authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  try {
    if (req.userRole !== 'student') {
      const mentor = queryOne<MentorRecordDB>(
        'SELECT id, name, email, role, avatar_url FROM mentors LIMIT 1'
      );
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
      queryOne<StudentRecordDB>(
        'SELECT id, name, roll_no, department, email, avatar_url, whatsapp_number, whatsapp_consent, in_app_notifications, active_status, created_at FROM students WHERE id = ?',
        [req.userId!]
      );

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
 * Returns minimized batch roster strictly to verified faculty / HOD / Principal / Super Admin.
 * Excludes unnecessary personal contact fields (email, whatsapp_number, consent flags).
 * Enforces department-level scoping for HOD callers.
 */
authRouter.get('/students', requireFacultyOrLeadership, (req: AuthenticatedRequest, res: Response) => {
  try {
    const allRows = queryAll<SafeStudentRosterRow>(
      `SELECT ${SAFE_STUDENT_ROSTER_COLUMNS} FROM students ORDER BY roll_no ASC`
    );

    if (req.userRole === 'hod') {
      const callerDeptKey = normalizeDepartmentKey(req.userDept);
      if (!callerDeptKey) {
        res.json({ students: [] });
        return;
      }
      if (!GENERAL_OVERSIGHT_DEPTS.has(callerDeptKey)) {
        const deptStudents = allRows.filter(
          (s) => normalizeDepartmentKey(s.department) === callerDeptKey
        );
        res.json({ students: deptStudents });
        return;
      }
    }

    res.json({ students: allRows });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Authorized on-demand student detail lookup.
 * Returns only non-sensitive profile & preference summary; enforces HOD department boundary.
 */
authRouter.get('/students/:id', requireFacultyOrLeadership, (req: AuthenticatedRequest, res: Response) => {
  try {
    const row = queryOne<SafeStudentRosterRow & { whatsapp_consent: number; in_app_notifications: number }>(
      `SELECT ${SAFE_STUDENT_ROSTER_COLUMNS}, whatsapp_consent, in_app_notifications FROM students WHERE id = ?`,
      [req.params.id]
    );

    if (!row) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    if (req.userRole === 'hod') {
      const callerDeptKey = normalizeDepartmentKey(req.userDept);
      if (
        !callerDeptKey ||
        (!GENERAL_OVERSIGHT_DEPTS.has(callerDeptKey) && normalizeDepartmentKey(row.department) !== callerDeptKey)
      ) {
        res.status(403).json({ error: 'Forbidden: Student belongs to a different department.' });
        return;
      }
    }

    const baseProfile: Record<string, any> = {
      id: row.id,
      name: row.name,
      roll_no: row.roll_no,
      department: row.department,
      avatar_url: row.avatar_url,
      active_status: row.active_status,
      created_at: row.created_at,
    };

    if (req.userRole === 'super_admin' || req.userRole === 'faculty') {
      baseProfile.whatsapp_consent = Boolean(row.whatsapp_consent);
      baseProfile.in_app_notifications = Boolean(row.in_app_notifications);
    }

    res.json({ student: baseProfile });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});
