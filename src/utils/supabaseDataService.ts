/**
 * Elite Track Supabase Data Service
 * Live relational persistence engine across all institutional tables.
 * Complies with PRODUCTION_READINESS_AUDIT.md and ARCHITECTURE.md v4.0.
 */

import { supabase } from './supabaseClient';
import { api } from './apiClient';
import {
  StudentRecord,
  CodingPlatformProfile,
  MentorCommand,
  CommandStatus,
  Opportunity,
  AcademicRecord,
  StudentSkill,
  StudentProject,
  StudentCertification,
  AchievementItem,
  PersistentContest,
  ContestReminder,
  ActivityNotification,
  UserRole,
  CohortGroup,
} from '../types';
import {
  DEFAULT_BATCH_YEAR,
  DEFAULT_FORUM_NAME,
  inferBatchYearFromRollNo,
  normalizeBatchYear,
} from './batchUtils';
import { getUserUploadedAvatarUrl } from './avatarUtils';

function parseNumericMetadataRecord(value: unknown): Record<string, number> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const parsed: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'number' && Number.isFinite(entry)) parsed[key] = entry;
  }
  return Object.keys(parsed).length > 0 ? parsed : undefined;
}

function parseBadgeMetadata(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const badges = [...new Set(
    value
      .filter((badge): badge is string => typeof badge === 'string')
      .map((badge) => badge.trim().slice(0, 80))
      .filter(Boolean)
  )].slice(0, 20);
  return badges.length > 0 ? badges : undefined;
}

function getCodeChefSolvedCount(metadata: unknown, totalSolved: unknown): number {
  const savedCount =
    metadata && typeof metadata === 'object' && !Array.isArray(metadata)
      ? Number(Object.entries(metadata).find(([key]) => key === 'selfReportedSolvedCount')?.[1])
      : Number.NaN;
  if (Number.isSafeInteger(savedCount) && savedCount >= 0 && savedCount <= 1_000_000) {
    return savedCount;
  }
  const verifiedCount = Number(totalSolved || 0);
  return Number.isSafeInteger(verifiedCount) && verifiedCount >= 0 ? verifiedCount : 0;
}

/**
 * Creates a clean blank StudentRecord for an authenticated user without fabricated data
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
    department: '',
    batchYear: DEFAULT_BATCH_YEAR,
    forumName: DEFAULT_FORUM_NAME,
    email: email,
    avatarUrl: getUserUploadedAvatarUrl(avatarUrl),
    careerObjective: '',
    technicalAchievements: '',
    academicCgpa: 0,
    academicRecords: [],
    skills: [],
    projects: [],
    certifications: [],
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
    cumulativeHistory: [],
  };
}

/**
 * Loads authenticated student profile and related records from Supabase
 */
export async function fetchLiveStudentProfile(
  userId: string,
  email: string,
  fallbackName: string = '',
  fallbackAvatar: string = ''
): Promise<StudentRecord> {
  if (!supabase) {
    const cached = localStorage.getItem(`elite_track_student_${userId}`);
    if (cached) {
      try {
        const cachedRecord = JSON.parse(cached) as StudentRecord;
        const linkedAt = new Date().toISOString();
        let migratedLinkDate = false;
        const platforms = (cachedRecord.platforms || []).map((platform) => {
          const isHeatmapPlatform = ['leetcode', 'codeforces'].includes(platform.platform.toLowerCase());
          if (isHeatmapPlatform && !platform.linkedAt && (platform.handle || platform.url)) {
            migratedLinkDate = true;
            return { ...platform, linkedAt };
          }
          return platform;
        });
        if (migratedLinkDate) {
          const normalizedRecord = { ...cachedRecord, platforms };
          try {
            localStorage.setItem(`elite_track_student_${userId}`, JSON.stringify(normalizedRecord));
          } catch (error) {
            console.warn('[supabaseDataService] Could not update cached platform link dates:', error);
          }
          return normalizedRecord;
        }
        return cachedRecord;
      } catch (e) {
        console.warn('Could not parse cached student profile:', e);
      }
    }
    return createBlankStudentRecord(userId, email, fallbackName, fallbackAvatar);
  }

  try {
    // 1. Fetch profile row
    const { data: profile, error: profErr } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (profErr) throw profErr;

    // 2. Fetch coding profiles
    const { data: codingRows } = await supabase
      .from('coding_profiles')
      .select('*')
      .eq('student_id', userId);

    const platforms: CodingPlatformProfile[] = (codingRows || []).map((row) => {
      const databasePlatformKey = String(row.platform || '').toLowerCase();
      const platformKey =
        databasePlatformKey === 'other' && String(row.custom_platform_name || '').toLowerCase() === 'codechef'
          ? 'codechef'
          : databasePlatformKey;
      const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
      const badgeSource =
        metadata.badgesSource === 'leetcode' || metadata.badgesSource === 'self-reported'
          ? metadata.badgesSource
          : undefined;
      return {
        id: row.id,
        platform: row.custom_platform_name || capitalize(row.platform),
        handle: row.handle_or_url || '',
        url: row.handle_or_url?.startsWith('http')
          ? row.handle_or_url
          : platformKey === 'codechef'
          ? `https://www.codechef.com/users/${row.handle_or_url}`
          : `https://${row.platform}.com/u/${row.handle_or_url}`,
        solvedCount:
          platformKey === 'codechef'
            ? getCodeChefSolvedCount(metadata, row.total_solved)
            : Number(row.total_solved || 0),
        secondaryLabel:
          platformKey === 'codechef'
            ? 'Problem Count'
            : row.rating ? 'Rating' : platformKey === 'codeforces' ? 'Rating' : 'Status',
        secondaryValue:
          platformKey === 'codechef'
            ? 'Self-reported'
            : row.rating ? String(row.rating) : platformKey === 'codeforces' ? 'Unrated' : 'Active',
        verificationType:
          platformKey === 'codechef'
            ? 'Self-reported'
            : row.verification_status === 'auto_verified'
            ? 'Auto-verified'
            : row.verification_status === 'pending_verification'
            ? 'Pending verification'
            : 'Self-reported',
        lastSynced: 'Recently synced',
        syncStatus:
          platformKey === 'codechef'
            ? 'synced'
            : row.verification_status === 'pending_verification' ? 'pending' : 'synced',
        linkedAt: row.profile_linked_at || undefined,
        easySolved: platformKey === 'leetcode' ? Number(row.easy_solved || 0) : undefined,
        mediumSolved: platformKey === 'leetcode' ? Number(row.medium_solved || 0) : undefined,
        hardSolved: platformKey === 'leetcode' ? Number(row.hard_solved || 0) : undefined,
        problemRatingRanges:
          platformKey === 'codeforces' ? parseNumericMetadataRecord(metadata.problemRatingRanges) : undefined,
        contestsCount:
          platformKey === 'codeforces' && typeof metadata.contestsCount === 'number'
            ? metadata.contestsCount
            : undefined,
        badges: platformKey === 'leetcode' ? parseBadgeMetadata(metadata.badges) : undefined,
        badgesSource: platformKey === 'leetcode' ? badgeSource : undefined,
        rating: Number(row.rating || 0),
        rank: row.global_rank ? `#${row.global_rank}` : undefined,
      };
    });

    // 3. Fetch academic records
    const { data: academicRows } = await supabase
      .from('academic_records')
      .select('*')
      .eq('student_id', userId)
      .order('semester', { ascending: true });

    const academicRecords: AcademicRecord[] = (academicRows || []).map((r) => ({
      id: r.id,
      studentId: r.student_id,
      semester: r.semester,
      gpa: Number(r.gpa || 0),
      cgpa: Number(r.cgpa || 0),
      standing: r.standing || 'Good Standing',
      arrearsCount: Number(r.arrears_count || 0),
      remarks: r.remarks,
      updatedAt: r.updated_at,
    }));

    // Calculate current CGPA from latest semester record or profile
    const latestCgpa = academicRecords.length > 0
      ? academicRecords[academicRecords.length - 1].cgpa
      : Number(profile?.academic_cgpa || 0);

    // 4. Fetch skills
    const { data: skillRows } = await supabase
      .from('student_skills')
      .select('*')
      .eq('student_id', userId);

    const skills: StudentSkill[] = (skillRows || []).map((s) => ({
      id: s.id,
      studentId: s.student_id,
      skillName: s.skill_name,
      category: s.category,
      proficiency: s.proficiency,
      verifiedByMentor: s.verified_by_mentor ?? false,
      verifierId: s.verifier_id,
    }));

    // 5. Fetch projects
    const { data: projectRows } = await supabase
      .from('student_projects')
      .select('*')
      .eq('student_id', userId);

    const projects: StudentProject[] = (projectRows || []).map((p) => ({
      id: p.id,
      studentId: p.student_id,
      title: p.title,
      description: p.description,
      techStack: p.tech_stack || [],
      githubUrl: p.github_url,
      demoUrl: p.demo_url,
      verifiedByMentor: p.verified_by_mentor ?? false,
      verifierId: p.verifier_id,
      createdAt: p.created_at,
    }));

    // 6. Fetch certifications
    const { data: certRows } = await supabase
      .from('student_certifications')
      .select('*')
      .eq('student_id', userId);

    const certifications: StudentCertification[] = (certRows || []).map((c) => ({
      id: c.id,
      studentId: c.student_id,
      title: c.title,
      issuingOrg: c.issuing_org,
      issueDate: c.issue_date,
      expiryDate: c.expiry_date,
      credentialId: c.credential_id,
      credentialUrl: c.credential_url,
      verifiedByMentor: c.verified_by_mentor ?? false,
    }));

    const verifiedPlatforms = platforms.filter((p) => p.verificationType === 'Auto-verified');
    const totalSolved = verifiedPlatforms.reduce((acc, p) => acc + (p.solvedCount || 0), 0);
    const verifiedLc = verifiedPlatforms.find((p) => p.platform === 'LeetCode');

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
      department: profile?.department || '',
      batchYear: normalizeBatchYear(profile?.batch_year, profile?.roll_no),
      forumName: profile?.forum_name || DEFAULT_FORUM_NAME,
      cohortId: profile?.cohort_id || undefined,
      careerObjective: profile?.career_objective || '',
      technicalAchievements: profile?.technical_achievements || '',
      academicCgpa: latestCgpa,
      academicRecords,
      skills,
      projects,
      certifications,
      whatsappNumber: profile?.phone_number || '',
      whatsappConsent: profile?.whatsapp_opt_in ?? false,
      whatsappVerified: profile?.whatsapp_verified ?? false,
      platforms,
      totalSolved,
      problemsEasy: verifiedLc?.easySolved ?? 0,
      problemsMedium: verifiedLc?.mediumSolved ?? 0,
      problemsHard: verifiedLc?.hardSolved ?? 0,
    };

    localStorage.setItem(`elite_track_student_${userId}`, JSON.stringify(loadedRecord));
    return loadedRecord;
  } catch (err) {
    console.warn('[supabaseDataService] Error fetching student profile:', err);
    return createBlankStudentRecord(userId, email, fallbackName, fallbackAvatar);
  }
}

function expandDepartmentAliases(dept?: string): string[] | null {
  if (!dept || dept === 'All Departments' || dept === 'All') return null;
  const lower = dept.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (lower === 'cse' || lower.includes('computerscience')) {
    return ['CSE', 'Computer Science & Engineering', 'Computer Science and Engineering'];
  }
  if (lower === 'it' || lower.includes('informationtechnology')) {
    return ['IT', 'Information Technology'];
  }
  if (lower === 'aids' || lower.includes('artificialintelligence') || lower.includes('datascience')) {
    return ['AI&DS', 'AI & DS', 'AIDS', 'Artificial Intelligence & Data Science'];
  }
  return [dept];
}

function isUuid(val?: string | null): boolean {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()));
}

/**
 * Saves or updates student profile to Supabase
 */
export async function persistStudentProfile(
  student: StudentRecord,
  userId: string
): Promise<boolean> {
  localStorage.setItem(`elite_track_student_${userId}`, JSON.stringify(student));
  localStorage.setItem('elite_track_name', student.name);

  if (!supabase) return true;

  try {
    let targetUserId = userId;
    if (!isUuid(targetUserId)) {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.id) return false;
      targetUserId = user.id;
      localStorage.setItem(`elite_track_student_${targetUserId}`, JSON.stringify({ ...student, id: targetUserId }));
    }

    // 1. Update existing profile safely without altering role/email, or insert student row if absent
    const resolvedBatch = normalizeBatchYear(student.batchYear, student.rollNo);
    const resolvedForum = student.forumName?.trim() || DEFAULT_FORUM_NAME;
    const cleanEmail = (student.email || '').trim().toLowerCase();

    const { data: existingProfile } = await supabase
      .from('profiles')
      .select('id, role, onboarding_completed')
      .eq('id', targetUserId)
      .maybeSingle();

    const mutableProfileFields = {
      full_name: student.name,
      career_objective: student.careerObjective,
      technical_achievements: student.technicalAchievements,
      academic_cgpa: student.academicCgpa,
      phone_number: student.whatsappNumber.trim() || null,
      whatsapp_opt_in: student.whatsappConsent,
      updated_at: new Date().toISOString(),
    };

    const writableProfileFields =
      existingProfile?.id && existingProfile.onboarding_completed && (existingProfile.role === 'student' || !existingProfile.role)
        ? mutableProfileFields
        : {
            ...mutableProfileFields,
            roll_no: student.rollNo.trim() || null,
            department: student.department,
            batch_year: resolvedBatch,
            forum_name: resolvedForum,
            onboarding_completed: true,
          };

    const { error: profErr } = existingProfile?.id
      ? await supabase.from('profiles').update(writableProfileFields).eq('id', targetUserId)
      : await supabase.from('profiles').insert({
          id: targetUserId,
          email: cleanEmail || `${targetUserId}@student.nec.edu.in`,
          role: 'student',
          ...writableProfileFields,
        });

    if (profErr) {
      console.warn('Could not persist profile table:', profErr.message);
      return false;
    }

    // 2. Persist coding profile handles/links ONLY — server-side /api/coding/sync owns verified metrics
    const { data: existingCodingRows } = await supabase
      .from('coding_profiles')
      .select('id, platform, custom_platform_name, handle_or_url, metadata')
      .eq('student_id', targetUserId);

    const existingList = existingCodingRows || [];

    for (const plat of student.platforms) {
      if (!plat.handle?.trim() && !plat.url?.trim()) continue;
      const platformKey = plat.platform.toLowerCase();
      const standardKeys = ['leetcode', 'codeforces', 'codechef', 'github'];
      const isStandard = standardKeys.includes(platformKey);
      const dbPlatform = isStandard ? platformKey : 'other';
      const nextHandleOrUrl = (plat.handle || plat.url || '').trim();
      const previousMetadata = existingList.find((row: any) => row.platform === dbPlatform)?.metadata;
      // Client-side RLS zeros total_solved, so keep this unverified CodeChef count in metadata.
      const metadata =
        platformKey === 'codechef' &&
        Number.isSafeInteger(plat.solvedCount) &&
        plat.solvedCount >= 0 &&
        plat.solvedCount <= 1_000_000
          ? {
              ...(previousMetadata && typeof previousMetadata === 'object' && !Array.isArray(previousMetadata)
                ? previousMetadata
                : {}),
              selfReportedSolvedCount: plat.solvedCount,
            }
          : undefined;

      const existingMatch = existingList.find((row: any) =>
        isStandard
          ? row.platform === dbPlatform
          : row.platform === 'other' &&
            (row.custom_platform_name || '').toLowerCase() === plat.platform.toLowerCase()
      );

      if (existingMatch?.id) {
        const updatePayload: Record<string, any> = {
          custom_platform_name: isStandard ? null : plat.platform,
          handle_or_url: nextHandleOrUrl,
          updated_at: new Date().toISOString(),
          ...(metadata ? { metadata } : {}),
        };
        const { error: cpUpdateErr } = await supabase
          .from('coding_profiles')
          .update(updatePayload)
          .eq('id', existingMatch.id);
        if (cpUpdateErr) {
          console.warn('[supabaseDataService] Coding profile handle update blocked:', cpUpdateErr.message);
        }
      } else {
        const insertPayload = {
          student_id: targetUserId,
          platform: dbPlatform,
          custom_platform_name: isStandard ? null : plat.platform,
          handle_or_url: nextHandleOrUrl,
          verification_status: isStandard ? 'pending_verification' : 'self_reported',
          updated_at: new Date().toISOString(),
          ...(metadata ? { metadata } : {}),
        };
        const { error: cpInsertErr } = await supabase
          .from('coding_profiles')
          .insert(insertPayload);
        if (cpInsertErr) {
          console.warn('[supabaseDataService] Coding profile insert blocked:', cpInsertErr.message);
        }
      }
    }

    return true;
  } catch (err) {
    console.error('[supabaseDataService] Failed to persist student profile:', err);
    return false;
  }
}

/**
 * Loads all real student records for faculty/HOD/Principal oversight
 * Supports optional department, batchYear, and forumName filtering
 */
export async function fetchAllStudents(
  department?: string,
  batchYear?: string,
  forumName?: string
): Promise<StudentRecord[]> {
  if (!supabase) return [];

  try {
    // Explicit non-sensitive field projection: exclude personal email, phone_number, and consent flags from general roster
    let query = supabase
      .from('profiles')
      .select(
        'id, full_name, roll_no, department, batch_year, forum_name, cohort_id, avatar_url, career_objective, academic_cgpa, updated_at, created_at, coding_profiles(id, student_id, platform, custom_platform_name, handle_or_url, total_solved, easy_solved, medium_solved, hard_solved, rating, global_rank, repos_count, verification_status, last_successful_sync_at, profile_linked_at, metadata)'
      )
      .eq('role', 'student');

    const deptAliases = expandDepartmentAliases(department);
    if (deptAliases) {
      query = query.in('department', deptAliases);
    }
    if (batchYear && batchYear !== 'All') {
      query = query.eq('batch_year', normalizeBatchYear(batchYear));
    }
    if (forumName && forumName !== 'All') {
      query = query.eq('forum_name', forumName);
    }

    const { data: rows, error } = await query.order('created_at', { ascending: false });

    if (error) throw error;
    if (!rows || rows.length === 0) return [];

    return rows.map((r: any) => {
      const platforms: CodingPlatformProfile[] = (r.coding_profiles || []).map((cp: any) => {
        const databasePlatformKey = (cp.platform || '').toLowerCase();
        const platName =
          databasePlatformKey === 'other' && (cp.custom_platform_name || '').toLowerCase() === 'codechef'
            ? 'codechef'
            : databasePlatformKey;
        const badgeSource =
          cp.metadata?.badgesSource === 'leetcode' || cp.metadata?.badgesSource === 'self-reported'
            ? cp.metadata.badgesSource
            : undefined;
        const rawHandle = cp.handle_or_url || '';
        const builtUrl = rawHandle.startsWith('http')
          ? rawHandle
          : platName === 'leetcode'
          ? `https://leetcode.com/u/${rawHandle}`
          : platName === 'codeforces'
          ? `https://codeforces.com/profile/${rawHandle}`
          : platName === 'codechef'
          ? `https://www.codechef.com/users/${rawHandle}`
          : platName === 'github'
          ? `https://github.com/${rawHandle}`
          : `https://${platName || 'coding'}.com`;

        return {
          id: cp.id,
          platform: cp.custom_platform_name || (platName === 'codechef' ? 'CodeChef' : capitalize(cp.platform)),
          handle: rawHandle,
          url: builtUrl,
          solvedCount:
            platName === 'codechef'
              ? getCodeChefSolvedCount(cp.metadata, cp.total_solved)
              : Number(cp.total_solved || 0),
          easySolved: platName === 'leetcode' ? Number(cp.easy_solved || 0) : undefined,
          mediumSolved: platName === 'leetcode' ? Number(cp.medium_solved || 0) : undefined,
          hardSolved: platName === 'leetcode' ? Number(cp.hard_solved || 0) : undefined,
          problemRatingRanges:
            platName === 'codeforces' ? parseNumericMetadataRecord(cp.metadata?.problemRatingRanges) : undefined,
          contestsCount:
            platName === 'codeforces' && typeof cp.metadata?.contestsCount === 'number'
              ? cp.metadata.contestsCount
              : undefined,
          badges: platName === 'leetcode' ? parseBadgeMetadata(cp.metadata?.badges) : undefined,
          badgesSource: platName === 'leetcode' ? badgeSource : undefined,
          secondaryLabel:
            platName === 'codechef' ? 'Problem Count' : cp.rating || platName === 'codeforces' ? 'Rating' : 'Status',
          secondaryValue:
            platName === 'codechef'
              ? 'Self-reported'
              : cp.rating ? String(cp.rating) : platName === 'codeforces' ? 'Unrated' : 'Active',
          verificationType:
            platName === 'codechef'
              ? 'Self-reported'
              : cp.verification_status === 'auto_verified'
              ? 'Auto-verified'
              : cp.verification_status === 'pending_verification'
              ? 'Pending verification'
              : 'Self-reported',
          lastSynced: 'Recent',
          syncStatus: cp.verification_status === 'pending_verification' ? 'pending' : 'synced',
          linkedAt: cp.profile_linked_at || undefined,
          rating: platName === 'codechef' ? undefined : Number(cp.rating || 0),
          rank: platName === 'codechef' || !cp.global_rank ? undefined : `#${cp.global_rank}`,
        };
      });

      const verifiedPlatforms = platforms.filter((p) => p.verificationType === 'Auto-verified');
      const totalSolved = verifiedPlatforms.reduce((sum, p) => sum + (p.solvedCount || 0), 0);
      const verifiedLc = verifiedPlatforms.find((p) => p.platform === 'LeetCode');

      return {
        id: r.id,
        name: r.full_name || 'Student',
        rollNo: r.roll_no || 'Unassigned',
        department: r.department || 'Engineering',
        batchYear: normalizeBatchYear(r.batch_year, r.roll_no),
        forumName: r.forum_name || DEFAULT_FORUM_NAME,
        cohortId: r.cohort_id || undefined,
        email: '',
        avatarUrl: getUserUploadedAvatarUrl(r.avatar_url),
        careerObjective: r.career_objective || '',
        academicCgpa: Number(r.academic_cgpa || 0),
        whatsappNumber: '',
        whatsappConsent: false,
        inAppNotifications: true,
        streakDays: 0,
        weeklyTargetSolved: 15,
        weeklyCurrentSolved: 0,
        totalSolved,
        contestsCount: 0,
        hackathonsCount: 0,
        commandsCompleted: 0,
        commandsTotal: 0,
        activeStatus: 'Active this week',
        lastActive: 'Recently',
        platforms,
        weeklyActivity: [],
        cumulativeHistory: [],
        problemsEasy: verifiedLc?.easySolved ?? 0,
        problemsMedium: verifiedLc?.mediumSolved ?? 0,
        problemsHard: verifiedLc?.hardSolved ?? 0,
      };
    });
  } catch (err) {
    console.warn('[supabaseDataService] Error fetching all students:', err);
    return [];
  }
}

/**
 * Authorized on-demand single-student contact lookup for Faculty mentors.
 * Only retrieves phone_number & opt-in flag when inspecting a single student dossier,
 * avoiding bulk phone PII exposure in general rosters.
 */
export async function fetchStudentMentorContact(
  studentId: string
): Promise<{ whatsappNumber: string; whatsappConsent: boolean } | null> {
  if (!supabase || !studentId) return null;
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('phone_number, whatsapp_opt_in')
      .eq('id', studentId)
      .maybeSingle();

    if (error || !data) return null;
    return {
      whatsappNumber: data.phone_number || '',
      whatsappConsent: Boolean(data.whatsapp_opt_in),
    };
  } catch {
    return null;
  }
}

/**
 * Loads institutional cohorts/forums from Supabase with clean fallback
 */
export async function fetchCohorts(): Promise<CohortGroup[]> {
  const fallback: CohortGroup[] = [
    {
      id: 'cohort-2029-elite',
      name: 'Elite Placement Forum · Batch 2029',
      batchYear: '2025 - 2029',
      forumName: 'Elite Placement Forum',
      departmentScope: 'All',
      isActive: true,
    },
    {
      id: 'cohort-2030-upcoming',
      name: 'Upcoming Junior Forum · Batch 2030',
      batchYear: '2026 - 2030',
      forumName: 'Junior Coding Forum',
      departmentScope: 'All',
      isActive: true,
    },
    {
      id: 'cohort-2031-upcoming',
      name: 'Upcoming Junior Forum · Batch 2031',
      batchYear: '2027 - 2031',
      forumName: 'Junior Coding Forum',
      departmentScope: 'All',
      isActive: true,
    },
  ];
  if (!supabase) return fallback;

  try {
    const { data, error } = await supabase
      .from('cohorts')
      .select('*')
      .order('batch_year', { ascending: true });
    if (error || !data || data.length === 0) return fallback;
    return data.map((c: any) => ({
      id: c.id,
      name: c.name,
      batchYear: c.batch_year,
      forumName: c.forum_name || DEFAULT_FORUM_NAME,
      departmentScope: c.department_scope || 'All',
      isActive: c.is_active ?? true,
      archivedAt: c.archived_at || null,
    }));
  } catch {
    return fallback;
  }
}

/**
 * Loads real commands from Supabase.
 */
export async function fetchLiveCommands(studentId?: string, department?: string): Promise<MentorCommand[]> {
  if (!supabase) return [];

  try {
    let query = supabase
      .from('commands')
      .select('*, command_assignments(*), profiles!commands_assigned_by_fkey(full_name, role)');

    const deptAliases = expandDepartmentAliases(department);
    if (deptAliases) {
      const quoted = deptAliases.map((d) => `"${d}"`).join(',');
      query = query.or(`target_type.eq.all,target_department.in.(${quoted})`);
    }

    const { data: cmdRows, error } = await query.order('created_at', { ascending: false });

    if (error) {
      console.warn('[supabaseDataService] Commands table query failed or empty:', error.message);
      return [];
    }

    if (!cmdRows || cmdRows.length === 0) return [];

    return cmdRows.map((c: any) => {
      const myAssignment = studentId
        ? (c.command_assignments || []).find((a: any) => a.student_id === studentId)
        : null;

      const myStatus: CommandStatus =
        myAssignment?.status === 'done'
          ? 'Done'
          : myAssignment?.status === 'in_progress'
            ? 'In progress'
            : 'Not started';

      return {
        id: c.id,
        title: c.title,
        description: c.description,
        dueDate: c.due_date
          ? new Date(c.due_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
          : 'No cutoff',
        assignedBy: c.profiles?.full_name || 'Placement Faculty',
        assignedByRole: c.profiles?.role === 'super_admin' ? 'Super Admin' : 'Placement Mentor',
        targetType: c.target_type || 'all',
        targetDepartment: c.target_department,
        targetStudentId: c.target_student_id,
        targetBatchYear: c.target_batch_year || 'All',
        targetForumName: c.target_forum_name || 'All',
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
 * Creates a new directive from faculty
 */
export async function createMentorDirective(cmd: {
  title: string;
  description: string;
  dueDate: string;
  assignedBy: string;
  targetType: 'all' | 'individual' | 'department';
  targetDepartment?: string;
  targetStudentId?: string;
  targetBatchYear?: string;
  targetForumName?: string;
  attachments?: string[];
}): Promise<boolean> {
  if (!supabase) return false;

  try {
    let assignedByUuid = isUuid(cmd.assignedBy) ? cmd.assignedBy : '';
    if (!assignedByUuid) {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.id) {
        console.warn('[supabaseDataService] Cannot insert directive without authenticated Supabase user UUID.');
        return false;
      }
      assignedByUuid = user.id;
    }

    const parsedDue = new Date(cmd.dueDate);
    const isoDueDate =
      cmd.dueDate && !isNaN(parsedDue.getTime())
        ? parsedDue.toISOString()
        : new Date(Date.now() + 7 * 86400000).toISOString();

    const { data: insertedCmd, error } = await supabase
      .from('commands')
      .insert({
        title: cmd.title,
        description: cmd.description,
        due_date: isoDueDate,
        assigned_by: assignedByUuid,
        target_type: cmd.targetType,
        target_department: cmd.targetDepartment || null,
        target_student_id: cmd.targetStudentId || null,
        target_batch_year: cmd.targetBatchYear || 'All',
        target_forum_name: cmd.targetForumName || 'All',
        attachments: cmd.attachments || [],
        created_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (error) throw error;

    // Seed command_assignments rows so students can submit status & reply cleanly
    if (insertedCmd?.id) {
      let targetStudentIds: string[] = [];
      if (cmd.targetType === 'individual' && isUuid(cmd.targetStudentId)) {
        targetStudentIds = [cmd.targetStudentId!];
      } else {
        let stuQuery = supabase.from('profiles').select('id').eq('role', 'student');
        const deptAliases = expandDepartmentAliases(cmd.targetDepartment);
        if (cmd.targetType === 'department' && deptAliases) {
          stuQuery = stuQuery.in('department', deptAliases);
        }
        if (cmd.targetBatchYear && cmd.targetBatchYear !== 'All') {
          stuQuery = stuQuery.eq('batch_year', normalizeBatchYear(cmd.targetBatchYear));
        }
        if (cmd.targetForumName && cmd.targetForumName !== 'All') {
          stuQuery = stuQuery.eq('forum_name', cmd.targetForumName);
        }
        const { data: targetStudents } = await stuQuery;
        targetStudentIds = (targetStudents || []).map((s: any) => s.id).filter(Boolean);
      }

      if (targetStudentIds.length > 0) {
        await supabase.from('command_assignments').upsert(
          targetStudentIds.map((sid) => ({
            command_id: insertedCmd.id,
            student_id: sid,
            status: 'not_started',
          })),
          { onConflict: 'command_id,student_id' }
        );
      }
    }

    return true;
  } catch (err) {
    console.error('[supabaseDataService] Error creating command:', err);
    return false;
  }
}

/**
 * Submits student reply to a mentor directive
 */
export async function submitCommandReply(
  commandId: string,
  studentId: string,
  status: CommandStatus,
  comment: string
): Promise<boolean> {
  if (!supabase) return false;

  try {
    const dbStatus = status === 'Done' ? 'done' : status === 'In progress' ? 'in_progress' : 'not_started';
    const { error } = await supabase.from('command_assignments').upsert(
      {
        command_id: commandId,
        student_id: studentId,
        status: dbStatus,
        student_comment: comment,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'command_id,student_id' }
    );
    if (error) {
      console.warn('Could not save directive reply to Supabase:', error.message);
      return false;
    }
    return true;
  } catch (e) {
    console.warn('Could not save command reply to Supabase:', e);
    return false;
  }
}

/**
 * Maps Supabase opportunities status values cleanly to canonical UI PipelineStage & EventStatus.
 */
function mapSupabaseOpportunityRecord(r: any, now: number = Date.now()): Opportunity {
  const rawStatus = String(r.status || 'approved').trim().toLowerCase();
  const explicitStage = r.approval_stage;
  const pipelineStage: Opportunity['pipelineStage'] =
    explicitStage === 'Fetched' ||
    explicitStage === 'Verified' ||
    explicitStage === 'Approved' ||
    explicitStage === 'Rejected'
      ? explicitStage
      : rawStatus === 'approved' || rawStatus === 'expired'
      ? 'Approved'
      : rawStatus === 'verified'
      ? 'Verified'
      : rawStatus === 'rejected'
      ? 'Rejected'
      : 'Fetched';

  const deadlineMs = r.registration_deadline ? new Date(r.registration_deadline).getTime() : NaN;
  const endMs = (r.end_date || r.event_end) ? new Date(r.end_date || r.event_end).getTime() : NaN;
  const hasValidDeadline = !Number.isNaN(deadlineMs);
  const hasValidEnd = !Number.isNaN(endMs);
  const explicitEventStatus = r.event_status;
  const isExpired =
    rawStatus === 'expired' ||
    explicitEventStatus === 'Expired' ||
    explicitEventStatus === 'Completed' ||
    explicitEventStatus === 'Cancelled' ||
    (explicitEventStatus === 'Ongoing'
      ? (hasValidEnd ? endMs < now : hasValidDeadline && deadlineMs < now)
      : hasValidDeadline && deadlineMs < now);
  const daysLeft =
    hasValidDeadline && !isExpired
      ? Math.max(0, Math.ceil((deadlineMs - now) / (1000 * 60 * 60 * 24)))
      : 0;

  return {
    id: r.id,
    title: r.title,
    company: r.company || r.company_or_organizer || r.organizer || 'Industry Partner',
    category: capitalize(r.category || 'Hackathon') as any,
    deadline: hasValidDeadline
      ? new Date(r.registration_deadline).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })
      : 'TBD',
    registrationDeadline: r.registration_deadline || null,
    eventStart: r.start_date || r.event_start || undefined,
    eventEnd: r.end_date || r.event_end || null,
    daysLeft,
    source: r.platform || r.source || 'Devpost',
    pipelineStage,
    eventStatus: isExpired
      ? hasValidEnd && endMs < now
        ? 'Completed'
        : 'Expired'
      : explicitEventStatus || 'Registration Open',
    contestRatingType: r.contest_rating_type || undefined,
    eligibility: r.eligibility || 'All engineering batches',
    prizeOrPerk: r.prize_or_perk || 'Certificate & Placement Opportunities',
    dates:
      r.start_date || r.event_start
        ? new Date(r.start_date || r.event_start).toLocaleDateString()
        : 'TBD',
    registrationUrl: r.registration_url || '#',
    officialEventUrl: r.official_event_url || r.registration_url || '#',
    description: r.description || '',
    saved: false,
    remindMe: false,
    tags: r.tags || [],
    eventMode: r.event_mode || 'online',
    isRegistrationUrlValid: Boolean(r.registration_url && r.registration_url !== '#'),
  };
}

/**
 * Detailed Supabase opportunity loader preserving error visibility vs genuine empty tables.
 */
export async function fetchLiveOpportunitiesDetailed(
  role: UserRole,
  _studentId?: string
): Promise<{ opportunities: Opportunity[]; error: string | null }> {
  const now = Date.now();
  let supaOpps: Opportunity[] = [];
  let supaError: string | null = null;

  if (supabase) {
    try {
      let query = supabase.from('opportunities').select('*');

      // Students strictly only see Approved opportunities
      if (role === 'student') {
        query = query.eq('status', 'approved');
      }

      const { data: rows, error } = await query.order('registration_deadline', { ascending: true });
      if (error) {
        supaError = `Supabase opportunities error: ${error.message}`;
      } else if (rows && rows.length > 0) {
        supaOpps = rows.map((r: any) => mapSupabaseOpportunityRecord(r, now));
      }
    } catch (err: any) {
      console.warn('[supabaseDataService] Error fetching opportunities:', err);
      supaError = err?.message || 'Failed to query Supabase opportunities.';
    }
  }

  let backendOpps: Opportunity[] = [];
  try {
    const res = await api.getOpportunities(role);
    if (Array.isArray(res)) {
      backendOpps = res.filter((o: Opportunity) =>
        role === 'student' ? o.pipelineStage === 'Approved' : true
      );
    }
  } catch (err) {
    console.warn('[supabaseDataService] Obj3 opportunities fetch skipped:', err);
  }

  // Merge without duplicates (Supabase institutional store + Obj3 discovery store)
  const seenKeys = new Set<string>();
  const merged: Opportunity[] = [];
  for (const opp of [...supaOpps, ...backendOpps]) {
    const key = `${String(opp.title || '').trim().toLowerCase()}::${String(opp.source || '').trim().toLowerCase()}`;
    if (!opp.id || seenKeys.has(opp.id) || (key !== '::' && seenKeys.has(key))) continue;
    seenKeys.add(opp.id);
    if (key !== '::') seenKeys.add(key);
    merged.push(opp);
  }

  return {
    opportunities: merged,
    error: merged.length > 0 ? null : supaError,
  };
}

/**
 * Loads real opportunities from Supabase
 */
export async function fetchLiveOpportunities(role: UserRole, studentId?: string): Promise<Opportunity[]> {
  const { opportunities } = await fetchLiveOpportunitiesDetailed(role, studentId);
  return opportunities;
}

/**
 * Persists faculty opportunity approval or rejection + verification audit record in Supabase
 */
export async function updateOpportunityApprovalInDb(
  oppId: string,
  decision: 'approved' | 'rejected',
  notes?: string
): Promise<boolean> {
  if (!supabase || !isUuid(oppId)) return false;

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return false;

    const { error: updErr } = await supabase
      .from('opportunities')
      .update({
        status: decision,
        verified_by: user.id,
        approved_at: decision === 'approved' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', oppId);

    if (updErr) throw updErr;

    await supabase.from('opportunity_verifications').insert({
      opportunity_id: oppId,
      verified_by: user.id,
      action: decision,
      notes: notes || (decision === 'approved' ? 'Approved by placement faculty' : 'Rejected by placement faculty'),
      verified_at: new Date().toISOString(),
    });

    return true;
  } catch (err) {
    console.warn('[supabaseDataService] Error updating opportunity status:', err);
    return false;
  }
}

export interface PendingAchievementRecord {
  id: string;
  studentId: string;
  studentName: string;
  title: string;
  category: string;
  eventName: string;
  monthYear: string;
  proofUrl?: string;
  description?: string;
  status: 'pending_verification' | 'verified' | 'rejected';
}

/**
 * Fetches student achievements pending faculty verification
 */
export async function fetchPendingAchievements(): Promise<PendingAchievementRecord[]> {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from('student_achievements')
      .select('*, profiles!student_achievements_student_id_fkey(full_name)')
      .order('created_at', { ascending: false });

    if (error || !data) return [];
    return data.map((a: any) => ({
      id: a.id,
      studentId: a.student_id,
      studentName: a.profiles?.full_name || 'Student',
      title: a.title,
      category: a.category,
      eventName: a.event_name,
      monthYear: a.month_year,
      proofUrl: a.proof_url,
      description: a.description,
      status: a.status,
    }));
  } catch {
    return [];
  }
}

/**
 * Approves or rejects a student achievement record in Supabase
 */
export async function verifyAchievementInDb(
  achievementId: string,
  status: 'verified' | 'rejected',
  notes?: string
): Promise<boolean> {
  if (!supabase || !isUuid(achievementId)) return false;

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) return false;

    const { error } = await supabase
      .from('student_achievements')
      .update({
        status,
        verified_by: user.id,
        verification_notes: notes || '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', achievementId);

    return !error;
  } catch {
    return false;
  }
}

/**
 * Loads persistent contest calendar
 */
export async function fetchPersistentContests(): Promise<PersistentContest[]> {
  if (!supabase) return [];

  try {
    const { data: rows, error } = await supabase
      .from('contests')
      .select('*')
      .order('start_time', { ascending: true });

    if (error) throw error;
    if (!rows || rows.length === 0) return [];

    const now = Date.now();

    return rows.map((r: any) => {
      const start = new Date(r.start_time).getTime();
      const end = new Date(r.end_time).getTime();

      let calculatedStatus: PersistentContest['status'] = r.status;
      if (r.status !== 'cancelled') {
        if (now < start) calculatedStatus = 'upcoming';
        else if (now >= start && now <= end) calculatedStatus = 'ongoing';
        else calculatedStatus = 'completed';
      }

      return {
        id: r.id,
        externalId: r.external_id,
        platform: r.platform,
        title: r.title,
        startTime: r.start_time,
        endTime: r.end_time,
        durationSeconds: r.duration_seconds || 7200,
        officialUrl: r.official_url,
        status: calculatedStatus,
        ratingType: r.rating_type || 'Rated',
        lastSyncedAt: r.last_synced_at || r.created_at,
      };
    });
  } catch (err) {
    console.warn('[supabaseDataService] Error fetching persistent contests:', err);
    return [];
  }
}

/**
 * Student sets or toggles a contest reminder
 */
export async function setContestReminder(
  studentId: string,
  contestId: string,
  offsetMinutes: 10 | 30 | 60 | 1440,
  channel: 'in_app' | 'email' = 'in_app'
): Promise<boolean> {
  if (!supabase) return true;

  try {
    // 1. Get contest start time
    const { data: contest } = await supabase
      .from('contests')
      .select('start_time')
      .eq('id', contestId)
      .single();

    if (!contest) return false;

    const scheduledTime = new Date(
      new Date(contest.start_time).getTime() - offsetMinutes * 60 * 1000
    ).toISOString();

    const { error } = await supabase.from('contest_reminders').upsert(
      {
        student_id: studentId,
        contest_id: contestId,
        reminder_offset_minutes: offsetMinutes,
        channel,
        scheduled_at: scheduledTime,
        status: 'pending',
      },
      { onConflict: 'student_id,contest_id,reminder_offset_minutes,channel' }
    );

    if (error) throw error;
    return true;
  } catch (err) {
    console.warn('[supabaseDataService] Error setting contest reminder:', err);
    return false;
  }
}

/**
 * Fetches notifications from Supabase
 */
export async function fetchLiveNotifications(userId: string): Promise<ActivityNotification[]> {
  if (!supabase) return [];

  try {
    const { data: rows, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    if (!rows || rows.length === 0) return [];

    return rows.map((r: any) => ({
      id: r.id,
      recipientId: r.recipient_id,
      title: r.title,
      message: r.message,
      timestamp: new Date(r.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      timeBucket: 'today',
      type: r.type || 'directive',
      unread: !(r.is_read ?? r.read ?? false),
      actionTab: r.action_tab,
    }));
  } catch (err) {
    console.warn('[supabaseDataService] Error fetching notifications:', err);
    return [];
  }
}

export interface DepartmentFacultyMentor {
  id: string;
  fullName: string;
  department: string;
  avatarUrl?: string;
  createdAt?: string;
}

/**
 * Fetches real faculty mentors assigned to the given department from public.profiles.
 * Uses explicit non-phone column projection only (id, full_name, department, avatar_url, created_at).
 */
export async function fetchDepartmentFaculty(department: string): Promise<DepartmentFacultyMentor[]> {
  if (!supabase) return [];

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, department, avatar_url, created_at')
      .eq('role', 'faculty')
      .order('full_name', { ascending: true });

    if (error || !data) return [];

    const normalize = (value?: string | null): string => {
      const clean = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (clean.includes('cse') || clean.includes('computerscience')) return 'cse';
      if (clean === 'it' || clean.includes('informationtechnology')) return 'it';
      if (clean.includes('aids') || clean.includes('artificialintelligence')) return 'aids';
      return clean;
    };

    const isGeneralOversight = /elite\s*squad|placement|training|general|administration/i.test(department || '');
    const targetDept = normalize(department);
    return data
      .filter((row: any) => isGeneralOversight || !targetDept || normalize(row.department) === targetDept)
      .map((row: any) => ({
        id: row.id,
        fullName: row.full_name || 'Faculty Mentor',
        department: row.department || department,
        avatarUrl: row.avatar_url || '',
        createdAt: row.created_at,
      }));
  } catch (err) {
    console.warn('[supabaseDataService] Error fetching department faculty:', err);
    return [];
  }
}

/**
 * Marks all unread notifications for the authenticated user as read in Supabase.
 */
export async function markAllNotificationsReadInDb(userId?: string | null): Promise<boolean> {
  if (!supabase || !userId || !isUuid(userId)) return false;

  try {
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', userId)
      .eq('is_read', false);

    if (error) {
      console.warn('[supabaseDataService] Failed to persist mark-all-read:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabaseDataService] Error persisting mark-all-read:', err);
    return false;
  }
}

/**
 * Allows any authenticated user to update their own display name and uploaded profile photo
 * without touching protected identity fields.
 */
export async function updateOwnProfileDisplay(
  userId: string | null | undefined,
  updates: { fullName?: string; avatarUrl?: string | null }
): Promise<boolean> {
  if (!supabase || !userId || !isUuid(userId)) return false;
  const payload: { full_name?: string; avatar_url?: string | null; updated_at: string } = {
    updated_at: new Date().toISOString(),
  };
  if (updates.fullName !== undefined) {
    const cleanName = String(updates.fullName || '').trim();
    if (!cleanName) return false;
    payload.full_name = cleanName;
  }
  if (updates.avatarUrl !== undefined) {
    payload.avatar_url = getUserUploadedAvatarUrl(updates.avatarUrl) || null;
  }
  if (Object.keys(payload).length === 1) return false;

  try {
    const { error } = await supabase
      .from('profiles')
      .update(payload)
      .eq('id', userId);

    if (error) {
      console.warn('[supabaseDataService] Profile name update error:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[supabaseDataService] Failed updating own profile display:', err);
    return false;
  }
}

function capitalize(s: string): string {
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}
