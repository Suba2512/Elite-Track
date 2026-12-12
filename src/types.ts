export type UserRole = 'student' | 'faculty' | 'hod' | 'principal' | 'super_admin';

export type AuthScreen =
  | 'login'
  | 'onboarding'
  | 'authenticated';

export type StudentTab =
  | 'home'
  | 'profile'
  | 'academic'
  | 'coding-profiles'
  | 'skills'
  | 'projects'
  | 'certifications'
  | 'achievements'
  | 'commands'
  | 'opportunities'
  | 'calendar'
  | 'assessments'
  | 'notifications'
  | 'analytics'
  | 'settings';

export type AdminTab =
  | 'dashboard'
  | 'issue-command'
  | 'opportunities-pipeline'
  | 'students'
  | 'student-detail'
  | 'command-tracking'
  | 'announcements'
  | 'analytics'
  | 'leaderboards'
  | 'settings';

export type HodTab =
  | 'overview'
  | 'cohort'
  | 'faculty-oversight'
  | 'directives'
  | 'reports'
  | 'opportunities'
  | 'settings';

export type PrincipalTab =
  | 'overview'
  | 'departments'
  | 'placement-readiness'
  | 'contests-hackathons'
  | 'institutional-reports'
  | 'settings';

export type SystemStateScreen =
  | 'none'
  | 'design-system'
  | '404'
  | '403'
  | '500'
  | 'no-internet'
  | 'maintenance'
  | 'sync-failed'
  | 'whatsapp-denied';

export type ValidationStatus = 'idle' | 'checking' | 'found' | 'not-found' | 'private';

export interface PlatformSyncPreview {
  verified: boolean;
  handle: string;
  solvedCount: number;
  easySolved?: number;
  mediumSolved?: number;
  hardSolved?: number;
  rating?: number;
  rank?: string | number;
  message?: string;
}

export interface CodingPlatformProfile {
  id: string;
  platform: 'LeetCode' | 'Codeforces' | 'CodeChef' | 'GitHub' | string;
  handle: string;
  url: string;
  solvedCount: number;
  secondaryLabel: string;
  secondaryValue: string;
  verificationType: 'Auto-verified' | 'Self-reported' | 'Pending verification';
  lastSynced: string;
  syncStatus: 'synced' | 'pending' | 'failed-private' | 'failed-not-found' | 'failed-api';
  linkedAt?: string;
  easySolved?: number;
  mediumSolved?: number;
  hardSolved?: number;
  problemRatingRanges?: Record<string, number>;
  contestsCount?: number;
  badges?: string[];
  badgesSource?: 'leetcode' | 'self-reported';
  rating?: number;
  rank?: string | number;
  streakDays?: number;
  submissionCalendar?: Record<string, number>;
}

export interface DailySolveEntry {
  date: string; // YYYY-MM-DD (IST)
  leetcode: number;
  codeforces: number;
}

export type CommandStatus = 'Not started' | 'In progress' | 'Done';

export interface StudentCommandReply {
  studentId: string;
  studentName: string;
  rollNo: string;
  status: CommandStatus;
  comment: string;
  updatedAt: string;
}

export interface MentorCommand {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  assignedBy: string;
  assignedByRole: string;
  targetType: 'all' | 'individual' | 'department';
  targetDepartment?: string;
  targetStudentId?: string;
  targetBatchYear?: string;
  targetForumName?: string;
  attachments: string[];
  createdAt: string;
  myStatus: CommandStatus;
  myComment: string;
  studentReplies: StudentCommandReply[];
}

export type OpportunityCategory = 'Hackathon' | 'Contest' | 'Hiring Challenge' | 'Internship' | 'Workshop';
export type PipelineStage = 'Fetched' | 'Verified' | 'Approved' | 'Rejected';

export type EventStatus =
  | 'Upcoming'
  | 'Registration Open'
  | 'Registration Closed'
  | 'Ongoing'
  | 'Completed'
  | 'Expired'
  | 'Cancelled'
  | 'Needs Verification';

export interface Opportunity {
  id: string;
  title: string;
  company: string;
  category: OpportunityCategory;
  deadline: string;
  daysLeft: number;
  source: 'Devpost' | 'Unstop' | 'MyCareerNet' | 'Manual' | 'LeetCode' | 'CodeChef' | 'Codeforces' | 'CodeGalatta' | string;
  pipelineStage: PipelineStage;
  edition?: string;
  eventStatus?: EventStatus;
  officialEventUrl?: string;
  sourceListingUrl?: string;
  registrationOpenDate?: string | null;
  registrationDeadline?: string | null;
  isRegistrationUrlValid?: boolean;
  linkVerifiedAt?: string | null;
  eventStart?: string;
  eventEnd?: string | null;
  durationText?: string;
  isDuplicateFlagged?: boolean;
  eligibility: string;
  prizeOrPerk: string;
  dates: string;
  registrationUrl: string;
  description: string;
  saved: boolean;
  remindMe: boolean;
  tags: string[];
  participationStatus?: 'Interested' | 'Registered' | 'Participating' | 'Completed' | 'Not Participating' | string;
  registrationConfirmedAt?: string | null;
  contestRatingType?: 'Rated' | 'Unrated' | 'Rating restricted' | 'Unknown' | string;
  eventMode?: 'online' | 'offline' | 'hybrid' | string;
  confidenceScore?: number;
  isMentorMandated?: boolean;
  mandatedMentorName?: string;
  mandatedCohort?: string;
  mandatedInstructions?: string;
  isEstimatedSchedule?: boolean;
}

export interface AcademicRecord {
  id: string;
  studentId: string;
  semester: number;
  gpa: number;
  cgpa: number;
  standing: 'Good Standing' | 'Academic Probation' | 'Distinction' | 'Dean\'s List';
  arrearsCount: number;
  remarks?: string;
  updatedAt: string;
}

export interface StudentSkill {
  id: string;
  studentId: string;
  skillName: string;
  category: 'Core Programming' | 'Web & Cloud' | 'AI & Data Science' | 'Systems & Networking' | 'Tools & DevOps';
  proficiency: 'Beginner' | 'Intermediate' | 'Advanced' | 'Proficient';
  verifiedByMentor: boolean;
  verifierId?: string;
}

export interface StudentProject {
  id: string;
  studentId: string;
  title: string;
  description: string;
  techStack: string[];
  githubUrl?: string;
  demoUrl?: string;
  verifiedByMentor: boolean;
  verifierId?: string;
  createdAt: string;
}

export interface StudentCertification {
  id: string;
  studentId: string;
  title: string;
  issuingOrg: string;
  issueDate?: string;
  expiryDate?: string;
  credentialId?: string;
  credentialUrl?: string;
  verifiedByMentor: boolean;
}

export interface AchievementItem {
  id: string;
  studentId?: string;
  title: string;
  subtitle: string;
  date: string;
  platform: string;
  category: 'Milestone' | 'Hackathon' | 'Streak' | 'Contest' | 'Paper / Research' | 'Project Exhibition' | 'Honor / Award';
  metricText: string;
  reflection: string;
  verifiedByMentor: boolean;
  status?: 'pending_verification' | 'verified' | 'rejected';
}

export interface PersistentContest {
  id: string;
  externalId: string;
  platform: 'LeetCode' | 'Codeforces' | 'CodeChef';
  title: string;
  startTime: string; // ISO UTC
  endTime: string;   // ISO UTC
  durationSeconds?: number;
  durationMinutes?: number;
  officialUrl?: string;
  url?: string;
  status: 'upcoming' | 'ongoing' | 'completed' | 'cancelled';
  ratingType?: 'Rated' | 'Unrated';
  lastSyncedAt: string;
  isEstimated?: boolean;
}

export interface ContestReminder {
  id: string;
  studentId: string;
  contestId: string;
  reminderOffsetMinutes?: 10 | 30 | 60 | 1440;
  channel?: 'in_app' | 'email';
  scheduledAt?: string;
  status?: 'pending' | 'delivered' | 'cancelled';
  reminderInterval?: '10m' | '30m' | '1h' | '1d';
  reminderTime?: string;
  dispatched?: boolean;
}

export interface ActivityNotification {
  id: string;
  recipientId?: string;
  title: string;
  message: string;
  timestamp: string;
  timeBucket: 'today' | 'earlier';
  type: 'directive' | 'command' | 'milestone' | 'opportunity' | 'achievement' | 'contest_reminder' | 'announcement' | 'assessment' | 'whatsapp';
  unread: boolean;
  actionTab?: StudentTab;
}

export interface MonthlyTechnicalActivity {
  id: string;
  month: string; // e.g. "November 2026", "October 2026", "September 2026"
  title: string;
  category: 'Hackathon' | 'Competitive Programming' | 'Project / Open Source' | 'Certification' | 'Research / Paper';
  description?: string;
  proofUrl?: string;
  dateAdded: string;
}

export interface CohortGroup {
  id: string;
  name: string;
  batchYear: string;
  forumName: string;
  departmentScope?: string;
  isActive: boolean;
  archivedAt?: string | null;
}

export interface StudentRecord {
  id: string;
  name: string;
  rollNo: string;
  department: string;
  batchYear?: string;
  forumName?: string;
  cohortId?: string;
  yearOfStudy?: number;
  email: string;
  avatarUrl: string;
  careerObjective: string;
  technicalAchievements?: string;
  academicCgpa?: number;
  academicRecords?: AcademicRecord[];
  skills?: StudentSkill[];
  projects?: StudentProject[];
  certifications?: StudentCertification[];
  monthlyActivities?: MonthlyTechnicalActivity[];
  whatsappNumber: string;
  whatsappConsent: boolean;
  whatsappVerified?: boolean;
  inAppNotifications: boolean;
  streakDays: number;
  weeklyTargetSolved: number;
  weeklyCurrentSolved: number;
  totalSolved: number;
  problemsSolved?: number;
  problemsEasy?: number;
  problemsMedium?: number;
  problemsHard?: number;
  contestsCount: number;
  hackathonsCount: number;
  commandsCompleted: number;
  commandsTotal: number;
  activeStatus: 'Active this week' | 'Needs check-in' | 'On track';
  lastActive: string;
  platforms: CodingPlatformProfile[];
  codingProfiles?: CodingPlatformProfile[];
  weeklyActivity: { day: string; problems: number; commits: number }[];
  cumulativeHistory: { month: string; total: number }[];
  dailySubmissions?: Record<string, DailySolveEntry>;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export type AssessmentCategory =
  | 'Coding'
  | 'Technical'
  | 'Aptitude'
  | 'Logical Reasoning'
  | 'MCQ'
  | 'Other';

export type AssessmentPlatform =
  | 'HackerRank'
  | 'Internal Elite Track Quiz'
  | 'Other External Platform';

export type AssessmentStatus =
  | 'Draft'
  | 'Scheduled'
  | 'In Progress'
  | 'Completed'
  | 'Results Published';

export type ParticipantState =
  | 'Assigned'
  | 'Submitted'
  | 'Absent'
  | 'Exempted'
  | 'Not Attempted';

export type ResultCompletionStatus = 'Submitted' | 'Partial' | 'Disqualified';

export interface AssessmentScoringPolicy {
  id: string;
  versionNumber: number;
  name: string;
  description?: string;
  normalizedScale: number;
  categoryWeights: Record<string, number>;
  minEligibilityPct: number;
  isActive: boolean;
  createdAt: string;
}

export interface AssessmentRecord {
  id: string;
  title: string;
  description: string;
  instructions: string;
  category: AssessmentCategory;
  platform: AssessmentPlatform;
  externalPlatformName?: string;
  externalUrl?: string;
  maxMarks: number;
  passingMarks: number;
  scoringWeight: number;
  scoringPolicyId?: string;
  scheduledDate: string; // YYYY-MM-DD
  startTime?: string | null;
  endTime?: string | null;
  conductedDate?: string | null;
  durationMinutes?: number | null;
  status: AssessmentStatus;
  resultsPublished: boolean;
  resultsPublishedAt?: string | null;
  targetBatchYear: string;
  targetForumName: string;
  targetDepartment: string;
  createdBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssessmentParticipant {
  id: string;
  assessmentId: string;
  studentId: string;
  participationState: ParticipantState;
  exemptionReason?: string;
  assignedAt: string;
  updatedAt: string;
}

export interface AssessmentResult {
  id: string;
  assessmentId: string;
  studentId: string;
  attemptNumber: number;
  obtainedMarks: number;
  maxMarks: number;
  percentage: number;
  normalizedPoints: number;
  policyVersion: number;
  completionStatus: ResultCompletionStatus;
  submittedAt: string;
  externalIdentifier?: string;
  importSource: string;
  importBatchId?: string | null;
  facultyComment?: string;
  recordedBy?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AssessmentImportBatch {
  id: string;
  assessmentId: string;
  fileName: string;
  sourcePlatform: string;
  totalRows: number;
  matchedCount: number;
  importedCount: number;
  skippedDuplicateCount: number;
  unmatchedCount: number;
  invalidCount: number;
  importedBy?: string | null;
  importedAt: string;
}

export interface AssessmentResultAuditLog {
  id: string;
  resultId?: string | null;
  assessmentId: string;
  studentId: string;
  action: 'created' | 'imported' | 'corrected' | 'deleted';
  previousMarks?: number | null;
  newMarks?: number | null;
  reason: string;
  changedBy?: string | null;
  changedAt: string;
}

export interface IndividualLeaderboardRow {
  rank: number;
  studentId: string;
  studentName: string;
  rollNo: string;
  department: string;
  batchYear: string;
  obtainedMarks: number;
  maxMarks: number;
  percentage: number;
  completionStatus: ResultCompletionStatus;
  submittedAt: string;
  attemptNumber: number;
  isPassed: boolean;
}

export interface OverallAssessmentContribution {
  assessmentId: string;
  title: string;
  category: AssessmentCategory;
  conductedDate: string;
  obtainedMarks: number;
  maxMarks: number;
  percentage: number;
  weight: number;
  normalizedPoints: number;
}

export interface OverallLeaderboardRow {
  rank: number;
  studentId: string;
  studentName: string;
  rollNo: string;
  department: string;
  batchYear: string;
  forumName: string;
  assessmentsAttempted: number;
  totalEligibleAssessments: number;
  weightedScore: number;
  averagePercentage: number;
  contributions: OverallAssessmentContribution[];
}

export interface AssessmentReportSummary {
  assessment: AssessmentRecord;
  assignedCount: number;
  submittedCount: number;
  absentCount: number;
  pendingCount: number;
  exemptedCount: number;
  highestScore: number | null;
  lowestScore: number | null;
  averageScore: number | null;
  averagePercentage: number | null;
  populationNote: string;
  leaderboard: IndividualLeaderboardRow[];
}

export interface StudentAssessmentHistoryItem {
  assessmentId: string;
  title: string;
  date: string;
  category: AssessmentCategory;
  platform: AssessmentPlatform;
  participationState: ParticipantState;
  resultsPublished: boolean;
  obtainedMarks: number | null;
  maxMarks: number;
  percentage: number | null;
  normalizedPoints: number | null;
  rank: number | null;
  totalRanked: number;
  completionStatus: ResultCompletionStatus | ParticipantState;
  facultyComment?: string;
}
