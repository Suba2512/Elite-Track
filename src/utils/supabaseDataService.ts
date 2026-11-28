import { supabase } from './supabaseClient';
import {
  StudentRecord,
  CodingPlatformProfile,
  MentorCommand,
  CommandStatus,
  MonthlyTechnicalActivity,
} from '../types';

/**
 * Creates a clean default StudentRecord for an authenticated user
 */
export function createBlankStudentRecord(
  userId: string,
  email: string,
  fullName: string = '',
  avatarUrl: string = ''
): StudentRecord {
  const displayName = fullName.trim() || email.split('@')[0] || 'Student';
  return {
    id: userId,
    name: displayName,
    rollNo: '',
    department: 'Computer Science & Engineering',
    email: email,
    avatarUrl:
      avatarUrl ||
      `https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80`,
    careerObjective: '',
    technicalAchievements: '',
    monthlyActivities: [],
    whatsappNumber: '',
    whatsappConsent: false,
    inAppNotifications: true,
    streakDays: 0,
    weeklyTargetSolved: 15,
    weeklyCurrentSolved: 0,
    totalSolved: 0,
    contestsCount: 0,
    hackathonsCount: 0,
    commandsCompleted: 0,
    commandsTotal: 0,
    activeStatus: 'Active this week',
    lastActive: 'Just now',
    platforms: [],
    weeklyActivity: [
      { day: 'Mon', problems: 0, commits: 0 },
      { day: 'Tue', problems: 0, commits: 0 },
      { day: 'Wed', problems: 0, commits: 0 },
      { day: 'Thu', problems: 0, commits: 0 },
      { day: 'Fri', problems: 0, commits: 0 },
      { day: 'Sat', problems: 0, commits: 0 },
      { day: 'Sun', problems: 0, commits: 0 },
    ],
    cumulativeHistory: [
      { month: 'Sep', total: 0 },
      { month: 'Oct', total: 0 },
      { month: 'Nov', total: 0 },
    ],
  };
}

/**
 * Loads the authenticated user's real student record from Supabase
 */
export async function fetchLiveStudentProfile(
  userId: string,
  email: string,
  fallbackName: string = '',
  fallbackAvatar: string = ''
): Promise<StudentRecord> {
  // If offline or Supabase not initialized, return clean blank record
  if (!supabase) {
    const cached = localStorage.getItem(`elite_track_student_${userId}`);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch (e) {
        console.warn('Could not parse cached student profile:', e);
      }
    }
    return createBlankStudentRecord(userId, email, fallbackName, fallbackAvatar);
  }

  try {
    // 1. Fetch profile row from public.profiles
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (profErr) throw profErr;

    // 2. Fetch coding profiles from public.coding_profiles
    const { data: codingRows, error: codingErr } = await supabase
      .from('coding_profiles')
      .select('*')
      .eq('student_id', userId);

    if (codingErr) throw codingErr;

    const platforms: CodingPlatformProfile[] = (codingRows || []).map((row) => ({
      id: row.id,
      platform: row.custom_platform_name || capitalize(row.platform),
      handle: row.handle_or_url || '',
      url: row.handle_or_url?.startsWith('http')
        ? row.handle_or_url
        : `https://${row.platform}.com/u/${row.handle_or_url}`,
      solvedCount: Number(row.total_solved || 0),
      secondaryLabel: row.rating ? 'Rating' : 'Status',
      secondaryValue: row.rating ? String(row.rating) : 'Active',
      verificationType:
        row.verification_status === 'auto_verified' ? 'Auto-verified' : 'Self-reported',
      lastSynced: 'Recently synced',
      syncStatus: 'synced',
      easySolved: Number(row.easy_solved || 0),
      mediumSolved: Number(row.medium_solved || 0),
      hardSolved: Number(row.hard_solved || 0),
    }));

    const totalSolved = platforms.reduce((acc, p) => acc + (p.solvedCount || 0), 0);

    const baseRecord = createBlankStudentRecord(
      userId,
      email,
      profile?.full_name || fallbackName,
      profile?.avatar_url || fallbackAvatar
    );

    const loadedRecord: StudentRecord = {
      ...baseRecord,
      name: profile?.full_name || baseRecord.name,
      rollNo: profile?.roll_no || '',
      department: profile?.department || 'Computer Science & Engineering',
      careerObjective: profile?.career_objective || '',
      whatsappNumber: profile?.phone_number || '',
      whatsappConsent: profile?.whatsapp_opt_in ?? false,
      platforms,
      totalSolved,
    };

    // Cache locally
    localStorage.setItem(`elite_track_student_${userId}`, JSON.stringify(loadedRecord));
    return loadedRecord;
  } catch (err) {
    console.warn('[supabaseDataService] Error fetching student profile:', err);
    return createBlankStudentRecord(userId, email, fallbackName, fallbackAvatar);
  }
}

/**
 * Saves or updates student profile to Supabase and localStorage
 */
export async function persistStudentProfile(
  student: StudentRecord,
  userId: string
): Promise<boolean> {
  // Always update local storage
  localStorage.setItem(`elite_track_student_${userId}`, JSON.stringify(student));
  localStorage.setItem('elite_track_name', student.name);

  if (!supabase) return true;

  try {
    // 1. Update public.profiles
    const { error: profErr } = await supabase
      .from('profiles')
      .update({
        full_name: student.name,
        roll_no: student.rollNo.trim() || null,
        department: student.department,
        career_objective: student.careerObjective,
        phone_number: student.whatsappNumber.trim() || null,
        whatsapp_opt_in: student.whatsappConsent,
        onboarding_completed: true,
        updated_at: new Date().toISOString(),
      })
      .eq('id', userId);

    if (profErr) {
      console.warn('Could not update profile table:', profErr.message);
    }

    // 2. Upsert coding profiles
    for (const plat of student.platforms) {
      const platformKey = plat.platform.toLowerCase();
      const standardKeys = ['leetcode', 'codeforces', 'codechef', 'github'];
      const isStandard = standardKeys.includes(platformKey);

      await supabase.from('coding_profiles').upsert(
        {
          student_id: userId,
          platform: isStandard ? platformKey : 'other',
          custom_platform_name: isStandard ? null : plat.platform,
          handle_or_url: plat.handle || plat.url,
          total_solved: plat.solvedCount || 0,
          easy_solved: plat.easySolved || 0,
          medium_solved: plat.mediumSolved || 0,
          hard_solved: plat.hardSolved || 0,
          verification_status:
            plat.verificationType === 'Auto-verified' ? 'auto_verified' : 'self_reported',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'student_id,platform' }
      );
    }

    return true;
  } catch (err) {
    console.error('[supabaseDataService] Failed to persist student profile:', err);
    return false;
  }
}

/**
 * Loads real commands from Supabase.
 * Returns empty array if mentors haven't issued any commands yet.
 */
export async function fetchLiveCommands(studentId?: string): Promise<MentorCommand[]> {
  if (!supabase) return [];

  try {
    const { data: cmdRows, error } = await supabase
      .from('commands')
      .select('*, command_assignments(*), profiles!commands_assigned_by_fkey(full_name, role)')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('[supabaseDataService] Commands table query failed or empty:', error.message);
      return [];
    }

    if (!cmdRows || cmdRows.length === 0) {
      return []; // Real empty state: No commands issued yet!
    }

    return cmdRows.map((c: any) => {
      const myAssignment = studentId
        ? (c.command_assignments || []).find((a: any) => a.student_id === studentId)
        : null;

      const myStatus: CommandStatus = myAssignment?.status === 'done'
        ? 'Done'
        : myAssignment?.status === 'in_progress'
        ? 'In progress'
        : 'Not started';

      return {
        id: c.id,
        title: c.title,
        description: c.description,
        dueDate: c.due_date ? new Date(c.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'No cutoff',
        assignedBy: c.profiles?.full_name || 'Placement Faculty',
        assignedByRole: c.profiles?.role === 'super_admin' ? 'Super Admin' : 'Placement Mentor',
        targetType: c.target_type || 'all',
        targetStudentId: c.target_student_id,
        attachments: c.attachments || [],
        createdAt: c.created_at ? new Date(c.created_at).toLocaleDateString() : 'Recently',
        myStatus,
        myComment: myAssignment?.student_comment || '',
        studentReplies: (c.command_assignments || []).map((a: any) => ({
          studentId: a.student_id,
          studentName: 'Student',
          rollNo: '',
          status: a.status === 'done' ? 'Done' : a.status === 'in_progress' ? 'In progress' : 'Not started',
          comment: a.student_comment || '',
          updatedAt: a.updated_at ? new Date(a.updated_at).toLocaleTimeString() : 'Recently',
        })),
      };
    });
  } catch (err) {
    console.warn('[supabaseDataService] Failed to fetch live commands:', err);
    return [];
  }
}

/**
 * Submits student reply to a mentor command
 */
export async function submitCommandReply(
  commandId: string,
  studentId: string,
  status: CommandStatus,
  comment: string
): Promise<boolean> {
  if (!supabase) return true;

  try {
    const dbStatus = status === 'Done' ? 'done' : status === 'In progress' ? 'in_progress' : 'not_started';
    await supabase.from('command_assignments').upsert(
      {
        command_id: commandId,
        student_id: studentId,
        status: dbStatus,
        student_comment: comment,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'command_id,student_id' }
    );
    return true;
  } catch (e) {
    console.warn('Could not save command reply to Supabase:', e);
    return false;
  }
}

function capitalize(s: string): string {
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
