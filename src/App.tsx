/**
 * Elite Track — Institutional Student Development & Placement Preparation Platform
 * Production Application Shell
 */

import React, { Suspense, lazy, useEffect, useState, useCallback, useRef } from 'react';
import {
  Award,
  BarChart3,
  Bell,
  Briefcase,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Code2,
  Compass,
  Edit3,
  ExternalLink,
  Home,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Terminal,
  Trophy,
  User,
  Users,
  WifiOff,
  X,
  Building,
  GraduationCap,
} from 'lucide-react';
import {
  AchievementItem,
  ActivityNotification,
  AdminTab,
  AssessmentParticipant,
  AssessmentRecord,
  AssessmentResult,
  AssessmentScoringPolicy,
  AuthScreen,
  CodingPlatformProfile,
  CommandStatus,
  MentorCommand,
  Opportunity,
  PipelineStage,
  StudentRecord,
  StudentTab,
  SystemStateScreen,
  ToastMessage,
  UserRole,
  PersistentContest,
} from './types';
import {
  calculateTotalSolvedAcrossPlatforms,
  updateCommandReply,
} from './utils/logic';
import {
  formatBatchShortLabel,
  getStudentForumName,
  isCommandTargetedToStudent,
} from './utils/batchUtils';
import { AuthAndOnboarding } from './components/AuthAndOnboarding';
import { DesignSystemDrawer } from './components/DesignSystemDrawer';
import { SystemStatesView } from './components/SystemStatesView';
const StudentPrimaryViews = lazy(() =>
  import('./components/StudentPrimaryViews').then((m) => ({ default: m.StudentPrimaryViews }))
);
const StudentSecondaryViews = lazy(() =>
  import('./components/StudentSecondaryViews').then((m) => ({ default: m.StudentSecondaryViews }))
);
const MentorWorkspace = lazy(() =>
  import('./components/workspaces/MentorWorkspace').then((m) => ({ default: m.MentorWorkspace }))
);
const HodWorkspace = lazy(() =>
  import('./components/workspaces/HodWorkspace').then((m) => ({ default: m.HodWorkspace }))
);
const PrincipalWorkspace = lazy(() =>
  import('./components/workspaces/PrincipalWorkspace').then((m) => ({ default: m.PrincipalWorkspace }))
);
const SuperAdminWorkspace = lazy(() =>
  import('./components/workspaces/SuperAdminWorkspace').then((m) => ({ default: m.SuperAdminWorkspace }))
);
import { PWAInstallButton } from './components/PWAInstallButton';
import { CompanyMonogram } from './components/Illustrations';
import { NotificationBellDropdown } from './components/NotificationBellDropdown';
import { BrandLogo } from './components/common/BrandLogo';
import { UserAvatar } from './components/common/UserAvatar';
import { api, DiscoveryObservabilityStats } from './utils/apiClient';
import {
  ACCOUNT_NOT_APPROVED_ERROR,
  ACCOUNT_NOT_APPROVED_MESSAGE,
  supabase,
  isSupabaseConfigured,
  resolveUserIdentity,
} from './utils/supabaseClient';
import { USER_AVATAR_BUCKET } from './utils/avatarUtils';
import {
  fetchLiveStudentProfile,
  persistStudentProfile,
  fetchAllStudents,
  fetchLiveCommands,
  submitCommandReply,
  createBlankStudentRecord,
  fetchLiveOpportunitiesDetailed,
  fetchLiveNotifications,
  createMentorDirective,
  markAllNotificationsReadInDb,
  updateOwnProfileDisplay,
} from './utils/supabaseDataService';
import { loadUnifiedOpportunities } from './utils/opportunitySync';
import { syncContests, scheduleContestReminder, getInstantContestsSnapshot } from './utils/contestSyncService';
import { fetchAssessmentBundle } from './utils/assessmentService';
import {
  LiquidOfflineBanner,
  LiquidLoadingOverlay,
} from './components/common/LiquidNetworkAndLoading';
import {
  RoleGuidedTour,
  getTourStorageKey,
} from './components/common/RoleGuidedTour';

export default function App() {
  const getInitialAuth = (): AuthScreen => {
    if (typeof window !== 'undefined') {
      const search = window.location.search || '';
      // Never trust localStorage or URL query flags when Supabase Auth is active
      if (!isSupabaseConfigured && import.meta.env.DEV) {
        const stored = localStorage.getItem('elite_track_auth');
        if (stored === 'authenticated') return 'authenticated';
        const params = new URLSearchParams(search);
        if (params.get('autostart') === '1') return 'authenticated';
        if (params.get('auth') === 'onboarding') return 'onboarding';
      }
    }
    return 'login';
  };

  const getInitialRole = (): UserRole => {
    if (!isSupabaseConfigured && import.meta.env.DEV && typeof window !== 'undefined') {
      const storedRole = localStorage.getItem('elite_track_role') as UserRole;
      if (storedRole && ['student', 'faculty', 'hod', 'principal', 'super_admin'].includes(storedRole)) {
        return storedRole;
      }
    }
    return 'student';
  };

  const [authScreen, setAuthScreen] = useState<AuthScreen>(getInitialAuth);
  const [role, setRole] = useState<UserRole>(getInitialRole);
  const [studentTab, setStudentTab] = useState<StudentTab>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('elite_track_student_tab') as StudentTab;
      if (saved) return saved;
    }
    return 'home';
  });
  const [darkMode, setDarkMode] = useState(false);
  const [userName, setUserName] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_name') || 'User';
    }
    return 'User';
  });
  const [userAvatarUrl, setUserAvatarUrl] = useState('');
  const [isAvatarUploading, setIsAvatarUploading] = useState(false);
  const [userDesignation, setUserDesignation] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_designation') || '';
    }
    return '';
  });
  const isSystemDesignationLocked =
    userDesignation === 'Dean' || userDesignation === 'Elite Squad Overview';
  const [userDept, setUserDept] = useState<string>('CSE');
  const [showProfileEditModal, setShowProfileEditModal] = useState(false);
  const [tempName, setTempName] = useState('');
  const [tempDesignation, setTempDesignation] = useState('');
  const [showGuidedTour, setShowGuidedTour] = useState(false);

  // Gently auto-show role-specific onboarding tour once per role after signing in
  useEffect(() => {
    if (authScreen !== 'authenticated' || typeof window === 'undefined') {
      setShowGuidedTour(false);
      return;
    }
    const key = getTourStorageKey(role);
    if (!localStorage.getItem(key)) {
      const timer = setTimeout(() => setShowGuidedTour(true), 650);
      return () => clearTimeout(timer);
    }
  }, [authScreen, role]);

  const handleSelectStudentTab = useCallback((tab: StudentTab) => {
    setStudentTab(tab);
    if (typeof window !== 'undefined') {
      localStorage.setItem('elite_track_student_tab', tab);
      window.history.replaceState({ authScreen: 'authenticated', tab }, '', window.location.href);
    }
  }, []);

  // Strict Super Admin Session Gate (Resolved exclusively from verified database session)
  const [isAdminSession, setIsAdminSession] = useState<boolean>(false);

  // Relational institutional domain state (ZERO fake seed data)
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [currentStudent, setCurrentStudent] = useState<StudentRecord>(() =>
    createBlankStudentRecord('local-user', 'student@nec.edu.in', 'Student')
  );
  const [commands, setCommands] = useState<MentorCommand[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [oppsLoading, setOppsLoading] = useState(false);
  const [oppsError, setOppsError] = useState<string | null>(null);
  const [achievements, setAchievements] = useState<AchievementItem[]>([]);
  const [notifications, setNotifications] = useState<ActivityNotification[]>([]);
  const [persistentContests, setPersistentContests] = useState<PersistentContest[]>([]);
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [assessmentParticipants, setAssessmentParticipants] = useState<AssessmentParticipant[]>([]);
  const [assessmentResults, setAssessmentResults] = useState<AssessmentResult[]>([]);
  const [scoringPolicies, setScoringPolicies] = useState<AssessmentScoringPolicy[]>([]);

  const refreshAssessments = useCallback(async () => {
    try {
      const bundle = await fetchAssessmentBundle();
      setAssessments(bundle.assessments);
      setAssessmentParticipants(bundle.participants);
      setAssessmentResults(bundle.results);
      setScoringPolicies(bundle.scoringPolicies);
    } catch (err) {
      console.warn('[App] Could not refresh assessment bundle:', err);
    }
  }, []);

  // Modals & Drawers
  const [systemState, setSystemState] = useState<SystemStateScreen>('none');
  const [selectedOpportunity, setSelectedOpportunity] = useState<Opportunity | null>(null);
  const [selectedAchievement, setSelectedAchievement] = useState<AchievementItem | null>(null);
  const [quickReplyCommand, setQuickReplyCommand] = useState<MentorCommand | null>(null);
  const [quickReplyStatus, setQuickReplyStatus] = useState<CommandStatus>('Done');
  const [quickReplyComment, setQuickReplyComment] = useState('');

  // Edge State toggles
  const [isSkeletonMode, setIsSkeletonMode] = useState(false);
  const [isGlobalLoading, setIsGlobalLoading] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('Synchronizing institutional portal...');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const triggerToast = (
    type: 'success' | 'error' | 'info',
    title: string,
    description?: string
  ) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, title, description }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  };

  const loadedUserIdRef = useRef<string | null>(null);
  const authInFlightUserIdRef = useRef<string | null>(null);
  const isLoggingOutRef = useRef<boolean>(false);
  const verifiedAdminUserRef = useRef<{ id: string; name: string; email: string; avatarUrl: string } | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadAvatar = async (file: File | null) => {
    if (!file) return;
    if (!supabase || !loadedUserIdRef.current || loadedUserIdRef.current.startsWith('preview-')) {
      triggerToast('error', 'Upload Unavailable', 'Sign in with an active account before uploading a profile photo.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      triggerToast('error', 'Unsupported Photo', 'Choose a JPEG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      triggerToast('error', 'Photo Too Large', 'Profile photos must be 2 MB or smaller.');
      return;
    }

    const userId = loadedUserIdRef.current;
    const objectPath = `${userId}/avatar`;
    setIsAvatarUploading(true);
    try {
      const { error: uploadError } = await supabase.storage
        .from(USER_AVATAR_BUCKET)
        .upload(objectPath, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: true,
        });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from(USER_AVATAR_BUCKET).getPublicUrl(objectPath);
      const avatarUrl = `${data.publicUrl}?v=${Date.now()}`;
      const saved = await updateOwnProfileDisplay(userId, { avatarUrl });
      if (!saved) throw new Error('The photo uploaded, but your profile could not be updated.');

      setUserAvatarUrl(avatarUrl);
      setCurrentStudent((previous) => ({ ...previous, avatarUrl }));
      setStudents((previous) =>
        previous.map((student) => (student.id === userId ? { ...student, avatarUrl } : student))
      );
      triggerToast('success', 'Profile Photo Updated', 'Your photo is now visible in your Elite Track profile.');
    } catch (error) {
      console.error('[App] Profile photo upload failed:', error);
      triggerToast(
        'error',
        'Upload Failed',
        error instanceof Error ? error.message : 'Could not upload your profile photo.'
      );
    } finally {
      setIsAvatarUploading(false);
      if (avatarFileInputRef.current) avatarFileInputRef.current.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    if (!supabase || !loadedUserIdRef.current || loadedUserIdRef.current.startsWith('preview-')) {
      triggerToast('error', 'Removal Unavailable', 'Sign in with an active account to remove your profile photo.');
      return;
    }

    const userId = loadedUserIdRef.current;
    setIsAvatarUploading(true);
    try {
      const saved = await updateOwnProfileDisplay(userId, { avatarUrl: null });
      if (!saved) {
        triggerToast('error', 'Removal Failed', 'Your profile photo could not be removed.');
        return;
      }

      setUserAvatarUrl('');
      setCurrentStudent((previous) => ({ ...previous, avatarUrl: '' }));
      setStudents((previous) =>
        previous.map((student) => (student.id === userId ? { ...student, avatarUrl: '' } : student))
      );

      const { error } = await supabase.storage.from(USER_AVATAR_BUCKET).remove([`${userId}/avatar`]);
      if (error) {
        console.warn('[App] Removed avatar reference but could not delete stored photo:', error.message);
        triggerToast('info', 'Photo Removed', 'Your profile now shows your initial; stored image cleanup could not be completed.');
        return;
      }
      triggerToast('success', 'Profile Photo Removed', 'Your profile now shows your initial.');
    } catch (error) {
      console.error('[App] Profile photo removal failed:', error);
      triggerToast('error', 'Removal Failed', 'Your profile photo could not be fully removed.');
    } finally {
      setIsAvatarUploading(false);
    }
  };

  // Dedicated history-safe auth navigation (Pushes history so browser Back navigates between screens rather than exiting)
  const navigateToAuth = useCallback((next: AuthScreen) => {
    if (typeof window !== 'undefined') {
      if (next !== authScreen) {
        window.history.pushState({ authScreen: next, tab: studentTab }, '', window.location.href);
      }
      if (next === 'authenticated') {
        localStorage.setItem('elite_track_auth', 'authenticated');
      } else if (next === 'onboarding') {
        localStorage.setItem('elite_track_auth', 'onboarding');
      }
    }
    setAuthScreen(next);
  }, [authScreen, studentTab]);

  // Browser History & Back-Button Resilience (Prevents tab or browser from abruptly closing)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Seed initial history state if not already set
    if (!window.history.state) {
      window.history.replaceState({ authScreen, tab: studentTab }, '', window.location.href);
    }

    const handlePopState = (e: PopStateEvent) => {
      // 1. If any modal / drawer is open, close it first on browser back
      if (selectedOpportunity) {
        setSelectedOpportunity(null);
        return;
      }
      if (selectedAchievement) {
        setSelectedAchievement(null);
        return;
      }
      if (quickReplyCommand) {
        setQuickReplyCommand(null);
        return;
      }
      if (systemState !== 'none') {
        setSystemState('none');
        return;
      }

      // 2. Handle the onboarding screen's browser history
      if (e.state && e.state.authScreen) {
        setAuthScreen(e.state.authScreen);
        if (e.state.tab) setStudentTab(e.state.tab);
      } else {
        // Fallback: return from onboarding to login rather than exiting the web app
        setAuthScreen((current) => {
          if (current === 'onboarding') {
            return 'login';
          }
          return current;
        });
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [selectedOpportunity, selectedAchievement, quickReplyCommand, systemState, authScreen, studentTab]);

  const resetLocalSessionState = useCallback(() => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem('elite_track_auth');
      localStorage.removeItem('elite_track_role');
      localStorage.removeItem('elite_track_email');
      localStorage.removeItem('elite_track_name');
      localStorage.removeItem('elite_track_designation');
      localStorage.removeItem('elite_track_is_admin');
      localStorage.removeItem('elite_track_student_tab');
    }
    setIsAdminSession(false);
    setUserDesignation('');
    setUserAvatarUrl('');
    verifiedAdminUserRef.current = null;
    setIsRoleSwitcherOpen(false);
    setIsGlobalLoading(false);
    loadedUserIdRef.current = null;
    authInFlightUserIdRef.current = null;
    setAuthScreen('login');
    setStudents([]);
    setCommands([]);
    setOpportunities([]);
    setNotifications([]);
  }, []);

  const handleLogout = async () => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;

    // Update UI & clear local storage immediately so logout is instantaneous
    resetLocalSessionState();

    try {
      if (supabase) {
        // Race signOut against a short timeout so offline/network lag never freezes logout
        await Promise.race([
          supabase.auth.signOut({ scope: 'local' }),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
      }
    } catch (err) {
      console.warn('[App] Supabase signOut warning:', err);
    } finally {
      isLoggingOutRef.current = false;
    }
  };

  // Load and refresh live data based on resolved user role
  const loadWorkspaceData = useCallback(async (userRole: UserRole, userId?: string, department: string = 'CSE', silent: boolean = false) => {
    if (!silent) {
      setIsGlobalLoading(true);
      setLoadingMessage('Loading student & placement data...');
    }

    // Hydrate contests immediately from local cache / schedule without blocking UI
    setPersistentContests(getInstantContestsSnapshot());

    const isPreviewSession = !userId || userId.startsWith('preview-');

    const fetchCoreData = async () => {
      const profileOrBatchPromise = (async () => {
        if (userRole === 'student') {
          let studentProfile: StudentRecord | null = null;
          if (userId && !isPreviewSession) {
            studentProfile = await fetchLiveStudentProfile(
              userId,
              localStorage.getItem('elite_track_email') || '',
              localStorage.getItem('elite_track_name') || ''
            );
            setCurrentStudent(studentProfile);
            setUserAvatarUrl(studentProfile.avatarUrl || '');
            setStudents([studentProfile]);
          } else {
            setCurrentStudent(createBlankStudentRecord('preview-user', 'preview@nec.edu.in', 'Preview User'));
            setUserAvatarUrl('');
            setStudents([]);
          }
        } else if (userRole === 'faculty' || userRole === 'hod') {
          const deptStudents = await fetchAllStudents(department);
          // When Supabase is configured, always show real registered students (no fake prefilled data)
          setStudents(deptStudents);
        } else if (userRole === 'principal') {
          const allStudents = await fetchAllStudents();
          setStudents(allStudents);
        } else if (userRole === 'super_admin') {
          // SuperAdminWorkspace fetches its dedicated /api/admin/* directory & analytics directly
          setStudents([]);
        }
      })();

      const commandsPromise = (async () => {
        const liveCmds = await fetchLiveCommands(userRole === 'student' && !isPreviewSession ? userId : undefined, department);
        // When Supabase is configured, show real directives (empty until faculty issues one)
        setCommands(liveCmds);
      })();

      const oppsPromise = (async () => {
        setOppsLoading(true);
        setOppsError(null);
        try {
          const result = await loadUnifiedOpportunities({
            role: userRole,
            isSupabaseConfigured,
            fetchSupabase: () => fetchLiveOpportunitiesDetailed(userRole, !isPreviewSession ? userId : undefined),
            fetchObj3: () => api.getOpportunitiesDetailed(userRole),
          });
          setOpportunities(result.opportunities);
          setOppsError(result.error);
        } catch (err: any) {
          setOpportunities([]);
          setOppsError(err?.message || 'Unable to load opportunities right now.');
        } finally {
          setOppsLoading(false);
        }
      })();

      const notifsPromise = (async () => {
        if (userId && !isPreviewSession) {
          const liveNotifs = await fetchLiveNotifications(userId);
          setNotifications(liveNotifs);
        } else {
          setNotifications([]);
        }
      })();

      await Promise.allSettled([
        profileOrBatchPromise,
        commandsPromise,
        oppsPromise,
        notifsPromise,
        refreshAssessments(),
      ]);
    };

    try {
      // Never allow blocking loading overlay to hang longer than 5 seconds
      await Promise.race([
        fetchCoreData(),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch (err) {
      console.warn('[App] Error refreshing workspace data:', err);
    } finally {
      if (!silent) {
        setIsGlobalLoading(false);
      }
    }

    // Refresh live contest APIs strictly in the background (never blocks app startup)
    syncContests()
      .then((liveContests) => {
        if (liveContests && liveContests.length > 0) {
          setPersistentContests(liveContests);
        }
      })
      .catch((err) => {
        console.warn('[App] Background contest sync skipped:', err);
      });
  }, []);

  const [isRoleSwitcherOpen, setIsRoleSwitcherOpen] = useState(false);

  useEffect(() => {
    if (!isRoleSwitcherOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-role-switcher]')) return;
      setIsRoleSwitcherOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsRoleSwitcherOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isRoleSwitcherOpen]);

  const handleSwitchPreviewRole = async (
    targetRole: UserRole,
    targetDept: string = 'CSE',
    targetName?: string,
    targetEmail?: string
  ) => {
    setIsRoleSwitcherOpen(false);
    if (import.meta.env.PROD) {
      triggerToast('error', 'Unavailable', 'Role preview is restricted to development environments.');
      return;
    }
    if (isSupabaseConfigured && !verifiedAdminUserRef.current) {
      triggerToast('error', 'Unauthorized', 'Super Admin database verification is required to switch preview roles.');
      return;
    }

    // Returning to Super Admin restores real verified admin session identity
    if (targetRole === 'super_admin' && verifiedAdminUserRef.current) {
      loadedUserIdRef.current = verifiedAdminUserRef.current.id;
      setRole('super_admin');
      setUserDept('Administration');
      setUserName(verifiedAdminUserRef.current.name);
      setUserAvatarUrl(verifiedAdminUserRef.current.avatarUrl);
      setAuthScreen('authenticated');
      triggerToast('info', 'Exited Preview Mode', `Returned to Super Admin session (${verifiedAdminUserRef.current.email}).`);
      await loadWorkspaceData('super_admin', verifiedAdminUserRef.current.id, 'Administration', true);
      return;
    }

    loadedUserIdRef.current = `preview-${targetRole}-${targetDept}`;
    const resolvedName = targetName || (
      targetRole === 'faculty' ? 'Dr. B. Shanmuga Priya' :
      targetRole === 'hod' ? (targetDept === 'IT' ? 'Dr. D. Manimegalai (HOD - IT)' : targetDept === 'AI&DS' ? 'Dr. M. Jayalakshmi (HOD - AI&DS)' : `Dr. V. Gomathi (HOD - ${targetDept})`) :
      targetRole === 'principal' ? 'Prof. Dr. K. Kalidasa Murugavel' :
      targetRole === 'student' ? 'Karthik Raja M (22CSE012)' : 'Super Administrator'
    );
    const resolvedEmail = targetEmail || (
      targetRole === 'faculty' ? 'shanmugapriya@nec.edu.in' :
      targetRole === 'hod' ? (targetDept === 'IT' ? 'hodit@nec.edu.in' : targetDept === 'AI&DS' ? 'hodai@nec.edu.in' : 'hodcse@nec.edu.in') :
      targetRole === 'principal' ? 'principal@nec.edu.in' :
      targetRole === 'student' ? '22cse012@nec.edu.in' : 'smslgr2512@gmail.com'
    );

    setRole(targetRole);
    setUserDept(targetDept);
    setUserName(resolvedName);
    setUserAvatarUrl('');
    setAuthScreen('authenticated');

    localStorage.setItem('elite_track_auth', 'authenticated');
    localStorage.setItem('elite_track_role', targetRole);
    localStorage.setItem('elite_track_name', resolvedName);
    localStorage.setItem('elite_track_email', resolvedEmail);
    if (verifiedAdminUserRef.current) {
      setIsAdminSession(true);
    }

    triggerToast('info', `Switched to ${targetRole === 'faculty' ? 'Faculty Mentor' : targetRole === 'hod' ? `HOD (${targetDept})` : targetRole.toUpperCase()} View`, `Active workspace loaded as ${resolvedName}.`);
    await loadWorkspaceData(targetRole, undefined, targetDept, true);
  };

  const handleMandateOpportunity = async (
    opp: Opportunity,
    targetDept: string,
    cutoffDate: string,
    instructions: string
  ) => {
    try {
      const ok = await createMentorDirective({
        title: `[Mandatory Challenge] ${opp.title}`,
        description: `${instructions || 'Official Placement Preparation Directive'}\n\nPlatform / Portal: ${opp.source}\nRegistration Link: ${opp.registrationUrl}\nEligibility: ${opp.eligibility}`,
        dueDate: cutoffDate || opp.deadline,
        assignedBy: userName || 'Institutional Mentor',
        targetType: targetDept === 'All' ? 'all' : 'department',
        targetDepartment: targetDept === 'All' ? undefined : targetDept,
      });

      if (isSupabaseConfigured && !ok) {
        triggerToast('error', 'Assignment Failed', 'Could not save directive in Supabase database.');
        return;
      }

      // Update opportunity state with mandate tag
      setOpportunities((prev) =>
        prev.map((o) =>
          o.id === opp.id
            ? {
                ...o,
                isMentorMandated: true,
                mandatedMentorName: userName || 'Dr. B. Shanmuga Priya',
                mandatedCohort: targetDept === 'All' ? 'All Departments' : `${targetDept} Students`,
              }
            : o
        )
      );

      // Refresh commands so it appears in commands tab immediately
      await loadWorkspaceData(role, currentStudent.id, userDept, true);
      triggerToast('success', 'Directive Issued', `Opportunity assigned to ${targetDept} students.`);
    } catch (err: any) {
      triggerToast('error', 'Assignment Failed', err.message || 'Could not issue directive.');
    }
  };

  // Handle authenticated user session
  const handleAuthUser = useCallback(async (user: any) => {
    if (!user || isLoggingOutRef.current) return;
    if (loadedUserIdRef.current === user.id || authInFlightUserIdRef.current === user.id) {
      // User is already loaded or loading; do not re-trigger on tab refocus!
      return;
    }
    // Never wipe out an active preview session when Chrome/Edge refocuses the tab
    if (loadedUserIdRef.current?.startsWith('preview-')) {
      return;
    }

    authInFlightUserIdRef.current = user.id;
    try {
      const identity = await Promise.race([
        resolveUserIdentity(user),
        new Promise<never>((_resolve, reject) =>
          setTimeout(() => {
            reject(new Error('PROFILE_LOOKUP_TIMEOUT'));
          }, 8000)
        ),
      ]);

      if (isLoggingOutRef.current) return;
      loadedUserIdRef.current = user.id;

      // Trust strictly database-resolved super_admin role (never email string matching alone)
      const isAdmin = identity.role === 'super_admin';
      if (isAdmin) {
        verifiedAdminUserRef.current = {
          id: user.id,
          name: identity.name,
          email: identity.email,
          avatarUrl: identity.avatarUrl,
        };
      } else {
        verifiedAdminUserRef.current = null;
      }

      const effectiveDept =
        identity.displayTitle === 'Dean'
          ? ''
          : identity.department || (identity.role === 'student' ? '' : 'CSE');

      setRole(identity.role);
      setUserName(identity.name);
      setUserAvatarUrl(identity.avatarUrl);
      setUserDept(effectiveDept);
      setUserDesignation(identity.displayTitle);
      setIsAdminSession(isAdmin);

      localStorage.setItem('elite_track_role', identity.role);
      localStorage.setItem('elite_track_email', identity.email);
      localStorage.setItem('elite_track_name', identity.name);
      if (identity.displayTitle) {
        localStorage.setItem('elite_track_designation', identity.displayTitle);
      } else {
        localStorage.removeItem('elite_track_designation');
      }
      localStorage.removeItem('elite_track_is_admin');

      if (identity.role === 'student' && !identity.onboardingCompleted) {
        setAuthScreen('onboarding');
        localStorage.setItem('elite_track_auth', 'onboarding');
      } else {
        setAuthScreen('authenticated');
        localStorage.setItem('elite_track_auth', 'authenticated');
      }

      await loadWorkspaceData(identity.role, user.id, effectiveDept);
    } catch (err: any) {
      console.warn('[App] handleAuthUser error:', err);
      loadedUserIdRef.current = null;
      setIsGlobalLoading(false);
      const errorMessage = String(err?.message || '');
      await supabase?.auth.signOut().catch(() => {});
      resetLocalSessionState();
      if (errorMessage.includes('ACCOUNT_DEACTIVATED')) {
        triggerToast(
          'error',
          'Account Deactivated',
          'Your institutional account has been deactivated. Contact the Super Admin.'
        );
      } else if (errorMessage.includes(ACCOUNT_NOT_APPROVED_ERROR)) {
        triggerToast('info', 'Access not enabled', ACCOUNT_NOT_APPROVED_MESSAGE);
      } else {
        triggerToast(
          'error',
          'Sign-in could not be completed',
          'We couldn’t verify your account right now. Please try again later.'
        );
      }
    } finally {
      if (authInFlightUserIdRef.current === user.id) {
        authInFlightUserIdRef.current = null;
      }
    }
  }, [loadWorkspaceData]);

  const handleAuthUserRef = useRef(handleAuthUser);
  useEffect(() => {
    handleAuthUserRef.current = handleAuthUser;
  }, [handleAuthUser]);

  const resetLocalSessionStateRef = useRef(resetLocalSessionState);
  useEffect(() => {
    resetLocalSessionStateRef.current = resetLocalSessionState;
  }, [resetLocalSessionState]);

  const loadWorkspaceDataRef = useRef(loadWorkspaceData);
  useEffect(() => {
    loadWorkspaceDataRef.current = loadWorkspaceData;
  }, [loadWorkspaceData]);

  // Listen for Supabase session & auth state changes (non-blocking, zero re-entrant loops)
  useEffect(() => {
    if (isSupabaseConfigured && supabase) {
      let isMounted = true;

      supabase.auth
        .getSession()
        .then(({ data: { session } }) => {
          if (!isMounted || isLoggingOutRef.current) return;
          if (session?.user) {
            if (loadedUserIdRef.current !== session.user.id && !loadedUserIdRef.current?.startsWith('preview-')) {
              handleAuthUserRef.current(session.user);
            }
          } else {
            // Never restore authenticated state from localStorage when Supabase has no valid session
            resetLocalSessionStateRef.current();
          }
        })
        .catch(() => {
          if (isMounted) setIsGlobalLoading(false);
        });

      const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
        if (!isMounted) return;
        // Keep listener synchronous & defer async work so Supabase Auth lock never deadlocks
        if (event === 'SIGNED_IN' && session?.user) {
          if (
            !isLoggingOutRef.current &&
            loadedUserIdRef.current !== session.user.id &&
            authInFlightUserIdRef.current !== session.user.id &&
            !loadedUserIdRef.current?.startsWith('preview-')
          ) {
            setTimeout(() => {
              if (isMounted && !isLoggingOutRef.current) {
                handleAuthUserRef.current(session.user);
              }
            }, 0);
          }
        } else if (event === 'SIGNED_OUT') {
          if (!isLoggingOutRef.current) {
            resetLocalSessionStateRef.current();
          }
        }
      });

      return () => {
        isMounted = false;
        subscription.unsubscribe();
      };
    } else if (!isSupabaseConfigured && import.meta.env.DEV && localStorage.getItem('elite_track_auth') === 'authenticated') {
      const storedRole = (localStorage.getItem('elite_track_role') as UserRole) || 'student';
      loadedUserIdRef.current = `preview-${storedRole}-CSE`;
      loadWorkspaceDataRef.current(storedRole, undefined, 'CSE', true);
    }
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  // Automatically refresh upcoming opportunities periodically and when returning to the tab
  useEffect(() => {
    if (authScreen !== 'authenticated') return;

    let lastRefreshAt = Date.now();
    const refreshOpportunitiesSilently = async () => {
      const uid = loadedUserIdRef.current;
      const isPreview = !uid || uid.startsWith('preview-');
      try {
        const result = await loadUnifiedOpportunities({
          role,
          isSupabaseConfigured,
          fetchSupabase: () => fetchLiveOpportunitiesDetailed(role, !isPreview ? uid || undefined : undefined),
          fetchObj3: () => api.getOpportunitiesDetailed(role),
        });
        setOpportunities(result.opportunities);
        setOppsError(result.error);
        lastRefreshAt = Date.now();
      } catch {
        // Preserve existing state on silent background tick
      }
    };

    const intervalId = window.setInterval(() => {
      void refreshOpportunitiesSilently();
    }, 3 * 60 * 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefreshAt > 60_000) {
        void refreshOpportunitiesSilently();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [authScreen, role]);

  const handleUpdateCurrentStudent = async (updated: StudentRecord) => {
    setCurrentStudent(updated);
    setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    if (updated.id) {
      await persistStudentProfile(updated, updated.id);
    }
  };

  const handleReplyCommand = async (
    commandId: string,
    newStatus: CommandStatus,
    newComment: string
  ) => {
    setCommands((prev) =>
      updateCommandReply(
        prev,
        commandId,
        currentStudent.id,
        currentStudent.name,
        currentStudent.rollNo,
        newStatus,
        newComment,
        'Just now'
      )
    );
    const saved = await submitCommandReply(commandId, currentStudent.id, newStatus, newComment);
    if (isSupabaseConfigured && !saved) {
      triggerToast('error', 'Sync Failed', 'Could not save directive reply to Supabase.');
      return;
    }
    triggerToast(
      'success',
      `Directive marked as "${newStatus}"`,
      'Faculty mentors have been updated with your submission.'
    );
  };

  const handleToggleSaveOpportunity = async (oppId: string) => {
    const target = opportunities.find((o) => o.id === oppId);
    setOpportunities((prev) =>
      prev.map((o) => (o.id === oppId ? { ...o, saved: !o.saved } : o))
    );
    await api.toggleSave(oppId);
    if (target) {
      triggerToast(
        'info',
        target.saved ? 'Removed from Saved' : 'Saved Opportunity',
        target.title
      );
    }
  };

  const handleToggleRemindOpportunity = async (oppId: string) => {
    const target = opportunities.find((o) => o.id === oppId);
    setOpportunities((prev) =>
      prev.map((o) => (o.id === oppId ? { ...o, remindMe: !o.remindMe } : o))
    );
    await api.toggleRemind(oppId);
    if (target) {
      triggerToast(
        'success',
        target.remindMe ? 'Reminder Cancelled' : 'Contest Reminder Scheduled',
        target.remindMe
          ? `Removed alert for ${target.company}`
          : `Alert registered before ${target.deadline}.`
      );
    }
  };

  const handleUpdateParticipationStatus = async (
    oppId: string,
    status: string,
    notes?: string
  ) => {
    setOpportunities((prev) =>
      prev.map((o) =>
        o.id === oppId
          ? {
            ...o,
            participationStatus: status,
            registrationConfirmedAt: status === 'Registered' ? new Date().toISOString() : o.registrationConfirmedAt,
          }
          : o
      )
    );
    await api.updateParticipationStatus(oppId, status, notes);
    triggerToast(
      'success',
      'Participation Status Updated',
      `Marked as ${status} for ${opportunities.find((o) => o.id === oppId)?.title || 'opportunity'}.`
    );
  };

  const unreadCount = notifications.filter((n) => n.unread).length;

  return (
    <div className="min-h-screen relative bg-[#F7F7FA] dark:bg-[#030304] text-[#0F172A] dark:text-[#F8FAFC] transition-colors selection:bg-amber-500/30">
      {/* Ambient Fluid Mesh Canvas for Liquid Glass Refraction (Zero-Blur Radial Gradients for 60fps Smoothness) */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div
          className="absolute -top-40 -left-40 w-[680px] h-[680px] rounded-full opacity-70 dark:opacity-90"
          style={{
            background: 'radial-gradient(circle, rgba(245,158,11,0.16) 0%, rgba(202,138,4,0.06) 45%, transparent 72%)',
          }}
        />
        <div
          className="absolute top-1/4 -right-40 w-[620px] h-[620px] rounded-full opacity-65 dark:opacity-80"
          style={{
            background: 'radial-gradient(circle, rgba(251,191,36,0.14) 0%, rgba(249,115,22,0.05) 45%, transparent 72%)',
          }}
        />
        <div
          className="absolute -bottom-40 left-1/3 w-[720px] h-[720px] rounded-full opacity-60 dark:opacity-75"
          style={{
            background: 'radial-gradient(circle, rgba(217,119,6,0.13) 0%, rgba(234,179,8,0.05) 45%, transparent 72%)',
          }}
        />
      </div>

      {/* Liquid Glass Network Resilience & Floating Status Pill */}
      <LiquidOfflineBanner />

      {/* Global Liquid Glass Sync / Loading Overlay */}
      <LiquidLoadingOverlay isVisible={isGlobalLoading} message={loadingMessage} />

      {/* Auth & Onboarding Routing */}
      {authScreen !== 'authenticated' ? (
        <div className="relative z-10">
          <AuthAndOnboarding
            screen={authScreen}
            onNavigateAuth={navigateToAuth}
            student={currentStudent}
            onUpdateStudent={handleUpdateCurrentStudent}
            onTriggerToast={triggerToast}
          />
        </div>
      ) : (
        <div className="relative z-10">
          {/* Admin Preview Mode Sticky Banner */}
          {isAdminSession && role !== 'super_admin' && (
            <div className="bg-gradient-to-r from-amber-600 via-amber-500 to-yellow-500 text-slate-950 px-4 sm:px-8 py-2 text-xs font-bold flex items-center justify-between border-b border-amber-600/60 shadow-lg sticky top-0 z-40 select-none">
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-0.5 rounded-full bg-black/25 text-black uppercase tracking-wider text-[10px] font-black border border-black/10">
                  ⚡ Super Admin Preview Mode
                </span>
                <span className="hidden sm:inline text-slate-950 text-xs">
                  Inspecting workspace as: <strong className="font-extrabold">{userName}</strong> ({role === 'faculty' ? 'Faculty Mentor' : role === 'hod' ? `HOD (${userDept})` : role === 'principal' ? 'Principal' : 'Student'})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-role-switcher
                  onClick={() => setIsRoleSwitcherOpen((prev) => !prev)}
                  className="px-2.5 py-1 rounded-lg bg-black/20 hover:bg-black/35 text-slate-950 font-bold text-[11px] transition-colors cursor-pointer"
                >
                  Switch Role ▾
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchPreviewRole('super_admin', 'Administration', 'Super Administrator', 'smslgr2512@gmail.com')}
                  className="px-3 py-1 rounded-lg bg-black text-amber-300 hover:bg-black/80 font-bold text-[11px] shadow-sm transition-all cursor-pointer"
                >
                  Exit Preview to Super Admin ✕
                </button>
              </div>
            </div>
          )}

          {/* Institutional Header: Skeuomorphic Deep Black & Amber Gold */}
          <header className="sticky top-0 z-30 bg-[#050507]/95 dark:bg-[#030304]/95 backdrop-blur-2xl text-white border-b border-amber-500/30 px-4 sm:px-8 h-16 flex items-center justify-between gap-6 shadow-[0_8px_32px_0_rgba(0,0,0,0.55),inset_0_1px_1px_0_rgba(245,158,11,0.3)]">
            {/* Left: Institution & Platform Identity */}
            <div className="flex items-center gap-3 select-none cursor-default">
              <BrandLogo variant="symbol" size="sm" theme="dark" className="h-9 w-auto" alt="Elite Track" />
              <div className="cursor-default">
                <div className="text-base sm:text-lg font-bold font-serif-display tracking-tight text-white flex items-center gap-2 cursor-default select-none">
                  <span>Elite Track</span>
                  <span className="text-[10px] font-sans px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold uppercase tracking-wider hidden sm:inline border border-amber-400/30 cursor-default">
                    NEC Autonomous
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 hidden sm:block cursor-default select-none">
                  National Engineering College · Placement & Coding Development
                </p>
              </div>
            </div>

            {/* Middle: Student Primary Navigation (when student role) */}
            {role === 'student' && (
              <nav
                aria-label="Student Navigation"
                className="hidden lg:flex items-center gap-6 text-xs font-semibold text-slate-300"
              >
                {[
                  { id: 'home' as const, label: 'Dashboard' },
                  { id: 'commands' as const, label: 'Mentor Directives' },
                  { id: 'opportunities' as const, label: 'Opportunities' },
                  { id: 'calendar' as const, label: 'Contest Calendar' },
                  { id: 'analytics' as const, label: 'Analytics' },
                  { id: 'profile' as const, label: 'My Profile' },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectStudentTab(item.id)}
                    className={`py-1 transition-colors whitespace-nowrap border-b-2 ${studentTab === item.id
                      ? 'text-amber-400 border-amber-400 font-bold'
                      : 'border-transparent text-slate-400 hover:text-white'
                      }`}
                  >
                    {item.label}
                  </button>
                ))}
              </nav>
            )}

            {/* Right: User Profile, Role Badge, Notification Bell & Sign Out */}
            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              {/* Role-Specific Guided Tour Replay Trigger */}
              <button
                type="button"
                onClick={() => setShowGuidedTour(true)}
                title="Open role-specific platform guide"
                aria-label="Open guided tour"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/12 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Guide</span>
              </button>

              {/* Notification Bell Dropdown */}
              <NotificationBellDropdown
                role={role}
                notifications={notifications}
                onMarkAllRead={() => {
                  setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
                  void markAllNotificationsReadInDb(loadedUserIdRef.current);
                  triggerToast('info', 'All Notifications Read');
                }}
                onNavigateStudentTab={(tab) => handleSelectStudentTab(tab)}
                onNavigateAdminTab={() => { }}
                onTriggerToast={triggerToast}
              />

              {/* Role Switcher Popover & User Identity Chip (Strictly Admin Gated) */}
              {isAdminSession && import.meta.env.DEV ? (
                <div className="relative">
                  <div className="flex items-center gap-1 rounded-xl bg-black/60 border border-amber-500/40 shadow-[inset_0_1px_1px_rgba(255,255,255,0.1)] pr-1.5">
                    <button
                      type="button"
                      onClick={() => setIsRoleSwitcherOpen(!isRoleSwitcherOpen)}
                      className="flex items-center gap-2 px-3 py-1.5 rounded-xl hover:bg-black/80 transition-all cursor-pointer group"
                      title="Click to preview platform as Faculty, HOD, Principal, or Student"
                    >
                      <div className="w-6 h-6 rounded-full bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 flex items-center justify-center text-xs font-black font-mono shadow-sm">
                        {role === 'super_admin' ? 'SA' : role === 'principal' ? 'P' : role === 'hod' ? 'H' : role === 'faculty' ? 'F' : 'S'}
                      </div>
                      <div className="text-left hidden sm:block">
                        <p className="text-xs font-bold leading-tight text-white truncate max-w-[130px]">
                          {userName}
                        </p>
                        <p className="text-[10px] text-amber-400 uppercase tracking-wider font-bold">
                          {userDesignation ||
                            (role === 'super_admin'
                              ? 'Super Admin'
                              : role === 'principal'
                              ? 'Principal'
                              : role === 'hod'
                              ? /elite\s*squad/i.test(userDept || '')
                                ? 'Elite Squad Overview'
                                : /placement|training|general|administration/i.test(userDept || '')
                                ? 'Placement Oversight'
                                : `HOD (${userDept})`
                              : role === 'faculty'
                              ? userName.trim().toLowerCase() === 'dean'
                                ? 'Dean'
                                : 'Faculty Mentor'
                              : 'Student')}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold ml-1 hidden md:inline">
                        Switch View ▾
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTempName(userName);
                        setTempDesignation(
                          userDesignation ||
                            (role === 'faculty'
                              ? 'Faculty Mentor'
                              : role === 'hod'
                              ? /placement|training|general|administration/i.test(userDept || '')
                                ? 'Placement Oversight'
                                : `HOD (${userDept})`
                              : role === 'principal'
                              ? 'Principal'
                              : role === 'super_admin'
                              ? 'Super Admin'
                              : 'Student')
                        );
                        setShowProfileEditModal(true);
                      }}
                      className="p-1.5 rounded-lg hover:bg-white/10 text-amber-300/80 hover:text-amber-200 transition-colors cursor-pointer"
                      aria-label="Edit your Name and Designation"
                      title="Edit your Name & Designation"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Dropdown Menu */}
                  {isRoleSwitcherOpen && (
                    <div
                      data-role-switcher
                      className="absolute right-0 mt-2 w-80 rounded-2xl bg-[#0A0A0E] border border-amber-500/40 shadow-2xl p-3 z-50 animate-in fade-in-50 backdrop-blur-2xl space-y-1"
                    >
                      <div className="px-3 py-2 border-b border-white/10 mb-2 flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 font-mono">
                          Institutional Role Switcher
                        </span>
                        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                          Live Preview
                        </span>
                      </div>

                      {[
                        {
                          role: 'faculty' as const,
                          dept: 'CSE',
                          name: 'Dr. B. Shanmuga Priya',
                          email: 'shanmugapriya@nec.edu.in',
                          title: 'Faculty Mentor',
                          subtitle: 'Dr. B. Shanmuga Priya · CSE Placement Cell',
                        },
                        {
                          role: 'hod' as const,
                          dept: 'CSE',
                          name: 'Dr. V. Gomathi',
                          email: 'hodcse@nec.edu.in',
                          title: 'HOD (CSE)',
                          subtitle: 'Dr. V. Gomathi · Department Governance',
                        },
                        {
                          role: 'hod' as const,
                          dept: 'IT',
                          name: 'Dr. D. Manimegalai',
                          email: 'hodit@nec.edu.in',
                          title: 'HOD (IT)',
                          subtitle: 'Dr. D. Manimegalai · Department Governance',
                        },
                        {
                          role: 'hod' as const,
                          dept: 'AI&DS',
                          name: 'Dr. M. Jayalakshmi',
                          email: 'hodai@nec.edu.in',
                          title: 'HOD (AI & DS)',
                          subtitle: 'Dr. M. Jayalakshmi · Department Governance',
                        },
                        {
                          role: 'principal' as const,
                          dept: 'Administration',
                          name: 'Prof. Dr. K. Kalidasa Murugavel',
                          email: 'principal@nec.edu.in',
                          title: 'Principal',
                          subtitle: 'Prof. Dr. K. Kalidasa Murugavel · Institutional Head',
                        },
                        {
                          role: 'student' as const,
                          dept: 'CSE',
                          name: 'Karthik Raja M (22CSE012)',
                          email: '22cse012@nec.edu.in',
                          title: 'Student (Karthik Raja M)',
                          subtitle: '22CSE012 · CSE Placement Track',
                        },
                        {
                          role: 'super_admin' as const,
                          dept: 'Administration',
                          name: 'Super Administrator',
                          email: 'smslgr2512@gmail.com',
                          title: 'Super Administrator',
                          subtitle: 'Subash · Root Governance',
                        },
                      ].map((item) => (
                        <button
                          key={`${item.role}-${item.dept}`}
                          type="button"
                          onClick={() => handleSwitchPreviewRole(item.role, item.dept, item.name, item.email)}
                          className={`w-full p-2.5 rounded-xl text-left transition-all flex items-start justify-between cursor-pointer ${
                            role === item.role && (item.role !== 'hod' || userDept === item.dept)
                              ? 'bg-amber-500/20 border border-amber-500/50'
                              : 'hover:bg-white/5 border border-transparent'
                          }`}
                        >
                          <div>
                            <p className="text-xs font-bold text-white leading-tight">
                              {item.title}
                            </p>
                            <p className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[220px]">
                              {item.subtitle}
                            </p>
                          </div>
                          {role === item.role && (item.role !== 'hod' || userDept === item.dept) && (
                            <span className="text-xs text-amber-400 font-bold">✓</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/40 border border-slate-700/60 shadow-sm cursor-default select-none">
                  <UserAvatar
                    name={userName}
                    src={userAvatarUrl}
                    className="w-6 h-6 shadow-sm"
                    textClassName="text-xs font-mono"
                  />
                  <div className="text-left hidden sm:block">
                    <p className="text-xs font-bold leading-tight text-white truncate max-w-[130px]">
                      {userName}
                    </p>
                    <p className="text-[10px] text-amber-400 uppercase tracking-wider font-bold">
                      {userDesignation ||
                        (role === 'principal'
                          ? 'Principal'
                          : role === 'hod'
                          ? /elite\s*squad/i.test(userDept || '')
                            ? 'Elite Squad Overview'
                            : /placement|training|general|administration/i.test(userDept || '')
                            ? 'Placement Oversight'
                            : `HOD (${userDept})`
                          : role === 'faculty'
                          ? userName.trim().toLowerCase() === 'dean'
                            ? 'Dean'
                            : 'Faculty Mentor'
                          : 'Student')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTempName(userName);
                      setTempDesignation(
                        userDesignation ||
                          (role === 'faculty'
                            ? userName.trim().toLowerCase() === 'dean'
                              ? 'Dean'
                              : 'Faculty Mentor'
                            : role === 'hod'
                            ? /elite\s*squad/i.test(userDept || '')
                              ? 'Elite Squad Overview'
                              : /placement|training|general|administration/i.test(userDept || '')
                              ? 'Placement Oversight'
                              : `HOD (${userDept})`
                            : role === 'principal'
                            ? 'Principal'
                            : 'Student')
                      );
                      setShowProfileEditModal(true);
                    }}
                    className="p-1 rounded-lg hover:bg-white/10 text-amber-300/80 hover:text-amber-200 transition-colors ml-0.5"
                    title="Edit your profile details and photo"
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                </div>
              )}

              {/* Theme Toggle */}
              <button
                type="button"
                onClick={() => setDarkMode(!darkMode)}
                aria-label="Toggle theme"
                className="p-2 rounded-xl bg-black/50 hover:bg-black/70 text-amber-300 hover:text-amber-200 transition-colors border border-amber-500/30"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              {/* Sign Out Button */}
              <button
                type="button"
                onClick={handleLogout}
                className="px-3 py-1.5 rounded-xl bg-black/50 hover:bg-rose-900/60 text-slate-300 hover:text-white text-xs font-bold border border-amber-500/30 hover:border-rose-500 transition-all flex items-center gap-1.5"
                title="Sign out of Elite Track"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-400 hover:text-white" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </header>

          {/* Main Layout Container */}
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-12">
            {/* Student Workspace */}
            {role === 'student' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Navigation Sidebar (Desktop) */}
                <aside className="hidden lg:block lg:col-span-3 space-y-4">
                  <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
                    <div className="flex items-center justify-between px-2 pb-2 border-b border-slate-100 dark:border-slate-800/80 mb-1">
                      <BrandLogo variant="horizontal" size="xs" className="h-5 w-auto" />
                      <span
                        title={getStudentForumName(currentStudent)}
                        className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold"
                      >
                        {formatBatchShortLabel(currentStudent.batchYear, currentStudent.rollNo)}
                      </span>
                    </div>
                    <div className="px-2 pb-1">
                      <span className="inline-block text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate max-w-full">
                        {getStudentForumName(currentStudent)}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-3">
                      Student Workspace
                    </span>
                    <div className="space-y-1">
                      {[
                        { id: 'home' as const, label: 'Dashboard', icon: Home },
                        { id: 'profile' as const, label: 'Student Profile', icon: User },
                        { id: 'coding-profiles' as const, label: 'Coding Handles', icon: Code2 },
                        { id: 'analytics' as const, label: 'Progress & Analytics', icon: BarChart3 },
                        { id: 'assessments' as const, label: 'Assessments', icon: ClipboardList },
                        { id: 'commands' as const, label: 'Mentor Directives', icon: Terminal },
                        { id: 'opportunities' as const, label: 'Opportunity Hub', icon: Briefcase },
                        { id: 'calendar' as const, label: 'Contest Calendar', icon: Calendar },
                        { id: 'achievements' as const, label: 'Achievements', icon: Award },
                        { id: 'notifications' as const, label: `Notifications (${unreadCount})`, icon: Bell },
                        { id: 'settings' as const, label: 'Settings', icon: Settings },
                      ].map((item) => {
                        const Icon = item.icon;
                        const active = studentTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectStudentTab(item.id)}
                            className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2.5 transition-all ${active
                              ? 'bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 shadow-[0_4px_14px_rgba(245,158,11,0.4),inset_0_1px_1px_rgba(255,255,255,0.7)]'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-amber-500/10 hover:text-amber-600 dark:hover:text-amber-400'
                              }`}
                          >
                            <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-slate-950' : 'text-amber-500/80'}`} />
                            <span className="truncate">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#0E2033] rounded-2xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm space-y-2 select-none cursor-default">
                    <div className="flex items-center gap-2">
                      <BrandLogo variant="symbol" size="xs" className="h-4 w-auto" />
                      <p className="text-xs font-bold text-slate-900 dark:text-white cursor-default">National Engineering College (Autonomous)</p>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed cursor-default">
                      Departments of CSE, IT & AI&DS · Autonomous Placement & Training Cell
                    </p>
                    <PWAInstallButton />
                  </div>
                </aside>

                {/* Main Student Canvas */}
                <main className="lg:col-span-9 min-w-0">
                  <Suspense
                    fallback={
                      <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                        Loading student workspace...
                      </div>
                    }
                  >
                    {studentTab === 'home' ||
                    studentTab === 'profile' ||
                    studentTab === 'coding-profiles' ||
                    studentTab === 'analytics' ? (
                    <StudentPrimaryViews
                      activeTab={studentTab}
                      student={currentStudent}
                      onUpdateStudent={handleUpdateCurrentStudent}
                      commands={commands.filter((c) => isCommandTargetedToStudent(c, currentStudent))}
                      opportunities={opportunities}
                      achievements={achievements}
                      onNavigateTab={handleSelectStudentTab}
                      onOpenCommandReply={(cmd) => {
                        setQuickReplyCommand(cmd);
                        setQuickReplyStatus(cmd.myStatus);
                        setQuickReplyComment(cmd.myComment);
                      }}
                      onOpenOpportunityDetail={setSelectedOpportunity}
                      onOpenAchievementDetail={setSelectedAchievement}
                      onTriggerToast={triggerToast}
                      onTriggerSystemState={setSystemState}
                      isSkeletonMode={isSkeletonMode}
                      allStudents={students}
                      assessments={assessments}
                      assessmentParticipants={assessmentParticipants}
                      assessmentResults={assessmentResults}
                    />
                  ) : (
                    <StudentSecondaryViews
                      activeTab={studentTab}
                      student={currentStudent}
                      onUpdateStudent={handleUpdateCurrentStudent}
                      commands={commands.filter((c) => isCommandTargetedToStudent(c, currentStudent))}
                      onReplyCommand={handleReplyCommand}
                      opportunities={opportunities}
                      oppsLoading={oppsLoading}
                      oppsError={oppsError}
                      onRetryOpportunities={() =>
                        loadWorkspaceData(role, loadedUserIdRef.current || undefined, userDept, true)
                      }
                      persistentContests={persistentContests}
                      userRole={role}
                      onMandateOpportunity={handleMandateOpportunity}
                      onToggleSaveOpportunity={handleToggleSaveOpportunity}
                      onToggleRemindOpportunity={handleToggleRemindOpportunity}
                      onOpenOpportunityDetail={setSelectedOpportunity}
                      achievements={achievements}
                      onOpenAchievementDetail={setSelectedAchievement}
                      notifications={notifications}
                      onMarkAllNotificationsRead={() => {
                        setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
                        triggerToast('info', 'All Notifications Read');
                      }}
                      onNavigateTab={handleSelectStudentTab}
                      darkMode={darkMode}
                      onToggleDarkMode={() => setDarkMode(!darkMode)}
                      onLogout={handleLogout}
                      onTriggerToast={triggerToast}
                      onTriggerSystemState={setSystemState}
                      onUpdateParticipationStatus={handleUpdateParticipationStatus}
                      allStudents={students}
                      assessments={assessments}
                      assessmentParticipants={assessmentParticipants}
                      assessmentResults={assessmentResults}
                      scoringPolicies={scoringPolicies}
                    />
                  )}
                  </Suspense>
                </main>
              </div>
            )}

            {/* Mentor / Faculty Workspace */}
            {role === 'faculty' && (
              <Suspense
                fallback={
                  <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                    Loading faculty workspace...
                  </div>
                }
              >
                <MentorWorkspace
                students={students}
                commands={commands}
                opportunities={opportunities}
                mentorName={userName}
                mentorDesignation={userDesignation}
                mentorDept={userDept}
                onRefreshData={() => loadWorkspaceData('faculty', undefined, userDept)}
                onTriggerToast={triggerToast}
                assessments={assessments}
                assessmentParticipants={assessmentParticipants}
                assessmentResults={assessmentResults}
                scoringPolicies={scoringPolicies}
                onRefreshAssessments={refreshAssessments}
                onEditProfile={() => {
                  setTempName(userName);
                  setTempDesignation(userDesignation || 'Faculty Mentor');
                  setShowProfileEditModal(true);
                }}
                />
              </Suspense>
            )}

            {/* HOD Workspace */}
            {role === 'hod' && (
              <Suspense
                fallback={
                  <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                    Loading HOD workspace...
                  </div>
                }
              >
                <HodWorkspace
                department={userDept}
                hodName={userName}
                students={students}
                commands={commands}
                opportunities={opportunities}
                onTriggerToast={triggerToast}
                assessments={assessments}
                assessmentParticipants={assessmentParticipants}
                assessmentResults={assessmentResults}
                scoringPolicies={scoringPolicies}
                onRefreshAssessments={refreshAssessments}
                onEditProfile={() => {
                  setTempName(userName);
                  setTempDesignation(
                    userDesignation ||
                      (/elite\s*squad/i.test(userDept || '') ? 'Elite Squad Overview' : `HOD (${userDept})`)
                  );
                  setShowProfileEditModal(true);
                }}
                />
              </Suspense>
            )}

            {/* Dedicated Super Admin Governance Workspace */}
            {role === 'super_admin' && (
              <Suspense
                fallback={
                  <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                    Loading Super Admin governance console...
                  </div>
                }
              >
                <SuperAdminWorkspace
                  adminName={userName}
                  adminEmail={
                    verifiedAdminUserRef.current?.email ||
                    localStorage.getItem('elite_track_email') ||
                    'super_admin@nec.edu.in'
                  }
                  onTriggerToast={triggerToast}
                />
              </Suspense>
            )}

            {/* Principal Institutional Oversight Workspace */}
            {role === 'principal' && (
              <Suspense
                fallback={
                  <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                    Loading institutional oversight workspace...
                  </div>
                }
              >
                <PrincipalWorkspace
                  principalName={userName}
                  executiveTitle={userDesignation || 'Principal'}
                  students={students}
                  commands={commands}
                  opportunities={opportunities}
                  onRefreshData={() => loadWorkspaceData('principal', undefined, userDept)}
                  onMandateOpportunity={handleMandateOpportunity}
                  onTriggerToast={triggerToast}
                  assessments={assessments}
                  assessmentParticipants={assessmentParticipants}
                  assessmentResults={assessmentResults}
                  scoringPolicies={scoringPolicies}
                  onRefreshAssessments={refreshAssessments}
                  onEditProfile={() => {
                    setTempName(userName);
                    setTempDesignation(userDesignation || 'Principal');
                    setShowProfileEditModal(true);
                  }}
                />
              </Suspense>
            )}
          </div>

          {/* Mobile Bottom Navigation for Students */}
          {role === 'student' && (
            <nav
              aria-label="Mobile Navigation"
              className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#050507] text-white border-t border-amber-500/20 h-16 px-2 grid grid-cols-5 items-center"
            >
              {[
                { id: 'home' as const, label: 'Home', icon: Home },
                { id: 'commands' as const, label: 'Directives', icon: Terminal },
                { id: 'opportunities' as const, label: 'Opportunities', icon: Compass },
                { id: 'calendar' as const, label: 'Calendar', icon: Calendar },
                { id: 'profile' as const, label: 'Profile', icon: User },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = studentTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectStudentTab(tab.id)}
                    className={`flex flex-col items-center justify-center min-h-[44px] transition-colors ${active ? 'text-amber-400 font-bold' : 'text-slate-400'
                      }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span className="text-[10px] mt-0.5">{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          )}
        </div>
      )}

      {/* Opportunity Detail Modal (Liquid Glass) */}
      {selectedOpportunity && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white/90 dark:bg-[#0E2033]/90 backdrop-blur-2xl max-w-lg w-full rounded-3xl p-6 sm:p-7 border border-white/80 dark:border-white/10 shadow-[0_24px_60px_-15px_rgba(10,25,47,0.3),inset_0_1.5px_1px_0_rgba(255,255,255,0.8)] space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <CompanyMonogram company={selectedOpportunity.company} size="lg" />
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    {selectedOpportunity.company} · {selectedOpportunity.category}
                  </p>
                  <h2 className="text-lg font-bold text-[#0A192F] dark:text-white mt-0.5">
                    {selectedOpportunity.title}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOpportunity(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {selectedOpportunity.description}
            </p>

            <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-900/60 backdrop-blur-md border border-slate-200/80 dark:border-slate-800 text-xs space-y-1.5 shadow-[inset_0_1px_2px_0_rgba(0,0,0,0.03)]">
              <p>
                <strong>Eligibility:</strong> {selectedOpportunity.eligibility}
              </p>
              <p>
                <strong>Deadline:</strong> {selectedOpportunity.deadline}
              </p>
              <p>
                <strong>Prizes / Perks:</strong> {selectedOpportunity.prizeOrPerk}
              </p>
            </div>

            <div className="flex gap-2.5 pt-2">
              {selectedOpportunity.registrationUrl && (
                <a
                  href={selectedOpportunity.registrationUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold hover:bg-[#162A45] dark:hover:bg-amber-400 transition-all inline-flex items-center justify-center gap-2 shadow-[0_4px_14px_rgba(10,25,47,0.3),inset_0_1px_1px_rgba(255,255,255,0.35)]"
                >
                  <span>Official Registration</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  handleToggleRemindOpportunity(selectedOpportunity.id);
                  setSelectedOpportunity(null);
                }}
                className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-600 bg-white/80 dark:bg-white/10 text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-100 dark:hover:bg-white/20 transition-all shadow-sm"
              >
                Set Reminder
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Command Reply Modal (Liquid Glass) */}
      {quickReplyCommand && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white/90 dark:bg-[#0E2033]/90 backdrop-blur-2xl max-w-md w-full rounded-3xl p-6 sm:p-7 border border-white/80 dark:border-white/10 shadow-[0_24px_60px_-15px_rgba(10,25,47,0.3),inset_0_1.5px_1px_0_rgba(255,255,255,0.8)] space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">
                  Directive from {quickReplyCommand.assignedBy}
                </p>
                <h3 className="text-base font-bold text-[#0A192F] dark:text-white">
                  {quickReplyCommand.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setQuickReplyCommand(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleReplyCommand(quickReplyCommand.id, quickReplyStatus, quickReplyComment);
                setQuickReplyCommand(null);
              }}
              className="space-y-3.5 text-xs"
            >
              <div>
                <label className="block font-semibold mb-1">Status</label>
                <select
                  value={quickReplyStatus}
                  onChange={(e) => setQuickReplyStatus(e.target.value as CommandStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                >
                  <option value="Not started">Not started</option>
                  <option value="In progress">In progress</option>
                  <option value="Done">Done</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">Progress Note & Solved Links</label>
                <textarea
                  rows={3}
                  required
                  value={quickReplyComment}
                  onChange={(e) => setQuickReplyComment(e.target.value)}
                  placeholder="Detail the problems solved, commits pushed, or milestones achieved..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 resize-none"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#0A192F] dark:bg-amber-500 text-white dark:text-slate-950 font-bold hover:bg-[#162A45] dark:hover:bg-amber-400 transition-all shadow-[0_4px_14px_rgba(10,25,47,0.3),inset_0_1px_1px_rgba(255,255,255,0.35)]"
              >
                Submit Status Update
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Quick Profile Name & Designation Modal (Faculty / Staff / User) */}
      {showProfileEditModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#0E2033] max-w-md w-full rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-2xl space-y-4 animate-in fade-in">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Profile Details</h3>
                <p className="text-xs text-slate-500">Update your profile. Photos are visible to other users; otherwise we show your initial.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileEditModal(false)}
                className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={tempName}
                  onChange={(e) => setTempName(e.target.value)}
                  placeholder="e.g. Dr. B. Shanmuga Priya"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                <UserAvatar
                  name={tempName || userName}
                  src={userAvatarUrl}
                  className="w-12 h-12"
                  textClassName="text-lg"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">Profile photo</p>
                  <p className="text-[11px] text-slate-500">JPEG, PNG, WebP, or GIF · up to 2 MB</p>
                  {!isSupabaseConfigured && (
                    <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                      Photo uploads require the Supabase profile storage setup.
                    </p>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => avatarFileInputRef.current?.click()}
                      disabled={
                        isAvatarUploading ||
                        !isSupabaseConfigured ||
                        !loadedUserIdRef.current ||
                        loadedUserIdRef.current.startsWith('preview-')
                      }
                      className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-300"
                    >
                      {isAvatarUploading ? 'Uploading…' : 'Choose photo'}
                    </button>
                    {userAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveAvatar()}
                        disabled={isAvatarUploading}
                        className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(event) => void handleUploadAvatar(event.target.files?.[0] || null)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Designation / Role
                </label>
                <input
                  type="text"
                  value={tempDesignation}
                  onChange={(e) => setTempDesignation(e.target.value)}
                  readOnly={isSystemDesignationLocked}
                  placeholder="e.g. Faculty Mentor · Placement Cell"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />

                {/* 1-click preset chips so users never need to type long details */}
                {!isSystemDesignationLocked && <div className="flex flex-wrap gap-1.5 mt-2">
                  <span className="text-[10px] text-slate-400 self-center">Quick pick:</span>
                  {[
                    'Faculty Mentor',
                    'Placement Faculty',
                    'Assistant Professor',
                    'Associate Professor',
                    'Head of Department',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setTempDesignation(chip)}
                      className="px-2 py-0.5 rounded-lg text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-amber-500/20 text-slate-600 dark:text-slate-300 transition-colors"
                    >
                      {chip}
                    </button>
                  ))}
                </div>}
                {isSystemDesignationLocked && (
                  <p className="mt-2 text-[10px] text-slate-500 dark:text-slate-400">
                    This display title is managed by the administrator.
                  </p>
                )}
              </div>
            </div>

            {role === 'student' && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-700 dark:text-slate-200">
                  Want to edit Bio, WhatsApp, or Coding Handles?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileEditModal(false);
                    handleSelectStudentTab('profile');
                  }}
                  className="font-bold text-amber-700 dark:text-amber-300 hover:underline shrink-0 cursor-pointer"
                >
                  Open Student Profile →
                </button>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowProfileEditModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const cleanName = tempName.trim();
                  const cleanDesig = isSystemDesignationLocked
                    ? userDesignation
                    : tempDesignation.trim();
                  if (cleanName) {
                    const saved = await updateOwnProfileDisplay(loadedUserIdRef.current, { fullName: cleanName });
                    const hasPersistedSession = Boolean(
                      isSupabaseConfigured &&
                      loadedUserIdRef.current &&
                      !loadedUserIdRef.current.startsWith('preview-')
                    );
                    if (hasPersistedSession && !saved) {
                      triggerToast('error', 'Profile Update Failed', 'Your display name could not be saved.');
                      return;
                    }
                    setUserName(cleanName);
                    localStorage.setItem('elite_track_name', cleanName);
                    if (role === 'student') {
                      setCurrentStudent((prev) => ({ ...prev, name: cleanName }));
                      setStudents((prev) =>
                        prev.map((s) => (s.id === currentStudent.id ? { ...s, name: cleanName } : s))
                      );
                    }
                  }
                  if (cleanDesig) {
                    setUserDesignation(cleanDesig);
                    localStorage.setItem('elite_track_designation', cleanDesig);
                  }
                  setShowProfileEditModal(false);
                  triggerToast('success', 'Profile Updated', 'Your display profile has been saved.');
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-xs hover:from-amber-400 hover:to-amber-500 shadow-sm cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Role-Specific Floating Guided Tour ("Smoke Message" Onboarding Overlay) */}
      <RoleGuidedTour
        role={role}
        displayTitle={userDesignation}
        isOpen={showGuidedTour}
        onClose={(markCompleted = true) => {
          setShowGuidedTour(false);
          if (markCompleted && typeof window !== 'undefined') {
            localStorage.setItem(getTourStorageKey(role), '1');
          }
        }}
        onNavigateStudentTab={(tab) => {
          handleSelectStudentTab(tab);
          setShowGuidedTour(false);
          if (typeof window !== 'undefined') {
            localStorage.setItem(getTourStorageKey(role), '1');
          }
        }}
      />

      {/* Toast Notification Stack (Liquid Glass Floating Badges) */}
      <div
        aria-live="polite"
        className="fixed bottom-6 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto bg-white/85 dark:bg-[#0E2033]/85 backdrop-blur-2xl rounded-2xl p-4 border shadow-[0_16px_36px_-8px_rgba(10,25,47,0.18),inset_0_1px_1px_rgba(255,255,255,0.85)] flex items-start justify-between gap-3 text-xs transition-all animate-in slide-in-from-bottom-2 ${t.type === 'error'
              ? 'border-rose-400/50 dark:border-rose-800'
              : t.type === 'success'
                ? 'border-emerald-400/50 dark:border-emerald-800'
                : 'border-white/60 dark:border-slate-700'
              }`}
          >
            <div>
              <p className="font-bold text-[#0A192F] dark:text-white">{t.title}</p>
              {t.description && (
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">{t.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
              aria-label="Dismiss toast"
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
