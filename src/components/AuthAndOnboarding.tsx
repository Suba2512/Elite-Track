import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { AuthScreen, CodingPlatformProfile, PlatformSyncPreview, StudentRecord, UserRole } from '../types';
import { calculateProgressPercentage, calculateTotalSolvedAcrossPlatforms } from '../utils/logic';
import {
  DEFAULT_BATCH_YEAR,
  DEFAULT_FORUM_NAME,
  inferBatchYearFromRollNo,
} from '../utils/batchUtils';
import { extractHandle } from '../utils/codingPlatformService';
import { api } from '../utils/apiClient';
import {
  signInWithGoogle,
  signInWithPasswordAuth,
  requestPasswordReset,
  updateUserPassword,
  isValidCollegeEmail,
  isSupabaseConfigured,
  supabase,
} from '../utils/supabaseClient';
import { NoCtrlVLoginScene } from './auth/NoCtrlVLoginScene';
import { BookOnboardingScene } from './auth/BookOnboardingScene';
import { BrandLogo } from './common/BrandLogo';

interface AuthAndOnboardingProps {
  screen: Exclude<AuthScreen, 'authenticated'>;
  role: UserRole;
  onSelectRole: (r: UserRole) => void;
  onNavigateAuth: (next: AuthScreen) => void;
  student: StudentRecord;
  onUpdateStudent: (updated: StudentRecord) => void;
  onTriggerToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
  onQuickDemoLogin?: (role: UserRole, email: string, name: string, dept: string) => void;
}

export const AuthAndOnboarding: React.FC<AuthAndOnboardingProps> = ({
  screen,
  onSelectRole,
  onNavigateAuth,
  student,
  onUpdateStudent,
  onTriggerToast,
  onQuickDemoLogin,
}) => {
  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Password reset state
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');
  const [resetSubmitted, setResetSubmitted] = useState(false);

  // Progressive Onboarding State (4 Clean Steps with localStorage resilience)
  const [step, setStepState] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const savedStep = localStorage.getItem('elite_track_onboarding_step');
      if (savedStep) return Number(savedStep);
    }
    return 1;
  });
  const setStep = (nextStep: number | ((prev: number) => number)) => {
    setStepState((prev) => {
      const val = typeof nextStep === 'function' ? nextStep(prev) : nextStep;
      if (typeof window !== 'undefined') {
        localStorage.setItem('elite_track_onboarding_step', String(val));
      }
      return val;
    });
  };

  const [name, setNameState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_onboarding_name') || student.name || '';
    }
    return student.name || '';
  });
  const setName = (val: string) => {
    setNameState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_onboarding_name', val);
  };

  const [rollNo, setRollNoState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_onboarding_rollno') || student.rollNo || '';
    }
    return student.rollNo || '';
  });

  const [batchYear, setBatchYearState] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('elite_track_onboarding_batch');
      if (saved) return saved;
    }
    return student.batchYear || inferBatchYearFromRollNo(student.rollNo) || DEFAULT_BATCH_YEAR;
  });
  const setBatchYear = (val: string, isManual: boolean = true) => {
    setBatchYearState(val);
    if (typeof window !== 'undefined') {
      localStorage.setItem('elite_track_onboarding_batch', val);
      if (isManual) localStorage.setItem('elite_track_onboarding_batch_manual', 'true');
    }
  };

  const [forumName, setForumNameState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_onboarding_forum') || student.forumName || DEFAULT_FORUM_NAME;
    }
    return student.forumName || DEFAULT_FORUM_NAME;
  });
  const setForumName = (val: string) => {
    setForumNameState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_onboarding_forum', val);
  };

  const setRollNo = (val: string) => {
    setRollNoState(val);
    if (typeof window !== 'undefined') {
      localStorage.setItem('elite_track_onboarding_rollno', val);
      if (localStorage.getItem('elite_track_onboarding_batch_manual') !== 'true') {
        const inferred = inferBatchYearFromRollNo(val);
        if (inferred) setBatchYear(inferred, false);
      }
    }
  };

  const [department, setDepartmentState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_onboarding_dept') || student.department || 'Computer Science & Engineering';
    }
    return student.department || 'Computer Science & Engineering';
  });
  const setDepartment = (val: string) => {
    setDepartmentState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_onboarding_dept', val);
  };

  const [careerObjective, setCareerObjectiveState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_onboarding_career') || student.careerObjective || '';
    }
    return student.careerObjective || '';
  });
  const setCareerObjective = (val: string) => {
    setCareerObjectiveState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_onboarding_career', val);
  };

  const [onboardingError, setOnboardingError] = useState('');

  // Platform Links (Persistent draft state so copying from another tab never blanks inputs)
  const [lcUrl, setLcUrlState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_draft_lc') || '';
    }
    return '';
  });
  const setLcUrl = (val: string) => {
    setLcUrlState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_draft_lc', val);
  };

  const [cfUrl, setCfUrlState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_draft_cf') || '';
    }
    return '';
  });
  const setCfUrl = (val: string) => {
    setCfUrlState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_draft_cf', val);
  };

  const [ccUrl, setCcUrlState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_draft_cc') || '';
    }
    return '';
  });
  const setCcUrl = (val: string) => {
    setCcUrlState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_draft_cc', val);
  };

  const [ghUrl, setGhUrlState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('elite_track_draft_gh') || '';
    }
    return '';
  });
  const setGhUrl = (val: string) => {
    setGhUrlState(val);
    if (typeof window !== 'undefined') localStorage.setItem('elite_track_draft_gh', val);
  };
  const [checkingPlatform, setCheckingPlatform] = useState<string | null>(null);
  const [platformSyncData, setPlatformSyncData] = useState<Record<string, PlatformSyncPreview>>({});

  // WhatsApp & Notifications
  const [inAppEnabled, setInAppEnabled] = useState(student.inAppNotifications);
  const [whatsappNumber, setWhatsappNumber] = useState(student.whatsappNumber || '');
  const [whatsappConsent, setWhatsappConsent] = useState(student.whatsappConsent);

  // Google OAuth Trigger
  const handleGoogleLogin = async () => {
    setLoginError('');
    setIsSubmitting(true);
    try {
      if (isSupabaseConfigured) {
        await signInWithGoogle();
      } else {
        throw new Error('Supabase configuration missing in environment.');
      }
    } catch (err: any) {
      setLoginError(err.message || 'Google OAuth failed to initialize.');
      setIsSubmitting(false);
    }
  };

  // Real Email & Password Login
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!isValidCollegeEmail(email)) {
      setLoginError('Please enter a valid institutional email address.');
      return;
    }
    if (!password || password.length < 6) {
      setLoginError('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (isSupabaseConfigured) {
        const authData = await signInWithPasswordAuth(email, password);
        if (authData?.user) {
          onTriggerToast('success', 'Authentication Successful', 'Loading institutional workspace...');
          onNavigateAuth('authenticated');
        }
      } else {
        throw new Error('Supabase authentication service is not connected.');
      }
    } catch (err: any) {
      const msg = err.message || '';
      if (msg.toLowerCase().includes('invalid login credentials')) {
        setLoginError(
          'Invalid credentials. If you previously registered using Google, please click "Continue with Google" above, or use "Forgot password?" below to set an email password.'
        );
      } else {
        setLoginError(msg || 'Invalid email or password.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Real Password Reset Request
  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!isValidCollegeEmail(recoveryEmail)) {
      setLoginError('Please enter a valid institutional email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      await requestPasswordReset(recoveryEmail);
      setResetSubmitted(true);
      onTriggerToast(
        'success',
        'Reset Link Dispatched',
        `A secure password recovery email has been sent to ${recoveryEmail}.`
      );
    } catch (err: any) {
      setLoginError(err.message || 'Failed to dispatch password recovery email.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Real Password Update
  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (newResetPassword.length < 8) {
      setLoginError('New password must be at least 8 characters.');
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setLoginError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      await updateUserPassword(newResetPassword);
      onTriggerToast('success', 'Password Updated', 'Your credentials have been securely updated. Please sign in.');
      onNavigateAuth('login');
    } catch (err: any) {
      setLoginError(err.message || 'Could not update password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Live Server-Side Verify Platform Links (never trusts client-fabricated stats)
  const handleVerifyPlatform = async (platformName: string, url: string) => {
    if (!url.trim()) {
      onTriggerToast('error', 'Empty Link', `Enter your ${platformName} URL or handle.`);
      return;
    }
    setCheckingPlatform(platformName);
    try {
      const handle = extractHandle(platformName, url);
      const res = await api.syncCodingPlatform(platformName, url);
      if (res.success && res.verified) {
        const verifiedCount = res.solvedCount ?? 0;
        setPlatformSyncData((prev) => ({
          ...prev,
          [platformName]: {
            verified: true,
            handle: res.handle || handle,
            solvedCount: verifiedCount,
            easySolved: res.easySolved,
            mediumSolved: res.mediumSolved,
            hardSolved: res.hardSolved,
            rating: res.rating,
            rank: res.rank,
            message: `Server-verified: ${verifiedCount} ${platformName === 'GitHub' ? 'repositories' : 'problems solved'}`,
          },
        }));
        onTriggerToast('success', `${platformName} Verified`, `Server verified @${res.handle || handle}`);
      } else {
        setPlatformSyncData((prev) => ({
          ...prev,
          [platformName]: {
            verified: false,
            handle: handle || '',
            solvedCount: 0,
            message: res.error || `Handle @${handle} saved as Pending verification until backend sync succeeds.`,
          },
        }));
        onTriggerToast(
          'info',
          `${platformName} Pending Verification`,
          res.error || 'Could not verify stats right now. Existing or zero unverified counts preserved.'
        );
      }
    } catch {
      const handle = extractHandle(platformName, url);
      setPlatformSyncData((prev) => ({
        ...prev,
        [platformName]: {
          verified: false,
          handle,
          solvedCount: 0,
          message: `Linked @${handle} (Pending verification).`,
        },
      }));
    } finally {
      setCheckingPlatform(null);
    }
  };

  // Finish Onboarding & Persist to Student Record
  const handleFinishOnboarding = async () => {
    const lcData = platformSyncData['LeetCode'];
    const cfData = platformSyncData['Codeforces'];
    const ccData = platformSyncData['CodeChef'];
    const ghData = platformSyncData['GitHub'];

    const coreProfiles: CodingPlatformProfile[] = [
      {
        id: 'plat-lc',
        platform: 'LeetCode',
        handle: lcData?.handle || extractHandle('LeetCode', lcUrl),
        url: lcUrl,
        solvedCount: lcData?.verified ? (lcData.solvedCount ?? 0) : 0,
        secondaryLabel: 'Rank',
        secondaryValue: lcData?.rank != null ? String(lcData.rank) : 'Unrated',
        verificationType: lcData?.verified ? 'Auto-verified' : 'Pending verification',
        lastSynced: lcData?.verified ? 'Just now' : 'Pending',
        syncStatus: lcData?.verified ? 'synced' : 'pending',
        easySolved: lcData?.verified ? (lcData.easySolved ?? 0) : 0,
        mediumSolved: lcData?.verified ? (lcData.mediumSolved ?? 0) : 0,
        hardSolved: lcData?.verified ? (lcData.hardSolved ?? 0) : 0,
      },
      {
        id: 'plat-cf',
        platform: 'Codeforces',
        handle: cfData?.handle || extractHandle('Codeforces', cfUrl),
        url: cfUrl,
        solvedCount: cfData?.verified ? (cfData.solvedCount ?? 0) : 0,
        secondaryLabel: 'Rating',
        secondaryValue: cfData?.rating ? `${cfData.rating}` : 'Unrated',
        verificationType: cfData?.verified ? 'Auto-verified' : 'Pending verification',
        lastSynced: cfData?.verified ? 'Just now' : 'Pending',
        syncStatus: cfData?.verified ? 'synced' : 'pending',
        rating: cfData?.rating,
        rank: cfData?.rank,
      },
      {
        id: 'plat-cc',
        platform: 'CodeChef',
        handle: ccData?.handle || extractHandle('CodeChef', ccUrl),
        url: ccUrl,
        solvedCount: ccData?.verified ? (ccData.solvedCount ?? 0) : 0,
        secondaryLabel: 'Rating & Stars',
        secondaryValue: ccData?.rating ? `${ccData.rank || '1★'} (${ccData.rating})` : 'Unrated',
        verificationType: ccData?.verified ? 'Auto-verified' : 'Pending verification',
        lastSynced: ccData?.verified ? 'Just now' : 'Pending',
        syncStatus: ccData?.verified ? 'synced' : 'pending',
        rating: ccData?.rating,
        rank: ccData?.rank,
      },
      {
        id: 'plat-gh',
        platform: 'GitHub',
        handle: ghData?.handle || extractHandle('GitHub', ghUrl),
        url: ghUrl,
        solvedCount: ghData?.verified ? (ghData.solvedCount ?? 0) : 0,
        secondaryLabel: 'Repositories',
        secondaryValue: `${ghData?.verified ? (ghData.solvedCount ?? 0) : 0} Repos`,
        verificationType: ghData?.verified ? 'Auto-verified' : 'Pending verification',
        lastSynced: ghData?.verified ? 'Just now' : 'Pending',
        syncStatus: ghData?.verified ? 'synced' : 'pending',
      },
    ];

    const total = calculateTotalSolvedAcrossPlatforms(
      coreProfiles.filter((p) => p.verificationType === 'Auto-verified')
    );

    onUpdateStudent({
      ...student,
      name: name.trim() || student.name,
      rollNo: rollNo.trim() || student.rollNo,
      department,
      batchYear,
      forumName,
      careerObjective: careerObjective.trim() || student.careerObjective,
      whatsappNumber: whatsappNumber.trim(),
      whatsappConsent,
      inAppNotifications: inAppEnabled,
      platforms: coreProfiles,
      totalSolved: total,
    });

    if (isSupabaseConfigured && supabase) {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) {
        onTriggerToast(
          'info',
          'Sign In Required to Save Profile',
          'Your onboarding details are saved locally as a draft. Please sign in with Google or your college account to activate your profile.'
        );
        onNavigateAuth('login');
        return;
      }
    }

    // Clear temporary onboarding draft storage upon successful setup
    if (typeof window !== 'undefined') {
      localStorage.removeItem('elite_track_onboarding_step');
      localStorage.removeItem('elite_track_onboarding_name');
      localStorage.removeItem('elite_track_onboarding_rollno');
      localStorage.removeItem('elite_track_onboarding_batch');
      localStorage.removeItem('elite_track_onboarding_batch_manual');
      localStorage.removeItem('elite_track_onboarding_forum');
      localStorage.removeItem('elite_track_onboarding_dept');
      localStorage.removeItem('elite_track_onboarding_career');
      localStorage.removeItem('elite_track_draft_lc');
      localStorage.removeItem('elite_track_draft_cf');
      localStorage.removeItem('elite_track_draft_cc');
      localStorage.removeItem('elite_track_draft_gh');
    }

    onTriggerToast('success', 'Profile Initialized', 'Welcome to your placement preparation workspace.');
    onNavigateAuth('authenticated');
  };

  // 1. FORGOT PASSWORD SCREEN
  if (screen === 'forgot-password') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-transparent">
        <div className="max-w-md w-full bg-white/90 dark:bg-[#0E2033]/90 backdrop-blur-2xl rounded-3xl p-8 border border-white/80 dark:border-white/10 shadow-[0_24px_60px_-15px_rgba(10,25,47,0.3),inset_0_1.5px_1px_0_rgba(255,255,255,0.8)]">
          <div className="flex items-center justify-between mb-6">
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Sign In</span>
            </button>
            <BrandLogo variant="symbol" size="xs" className="h-6 w-auto" />
          </div>

          <h1 className="text-2xl font-bold font-serif-display text-[#0A192F] dark:text-white">
            Reset Password
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2 leading-relaxed">
            Enter your registered college email address. We will dispatch an official password reset link directly to your inbox.
          </p>

          {loginError && (
            <div role="alert" className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {loginError}
            </div>
          )}

          {resetSubmitted ? (
            <div className="mt-6 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-3">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-semibold text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Recovery Email Dispatched</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Check your inbox at <strong className="font-mono">{recoveryEmail}</strong>. Click the institutional recovery link to set your new password.
              </p>
              <button
                type="button"
                onClick={() => onNavigateAuth('login')}
                className="w-full mt-2 py-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold"
              >
                Return to Login
              </button>
            </div>
          ) : (
            <form onSubmit={handleRequestPasswordReset} className="mt-6 space-y-4">
              <div>
                <label htmlFor="recovery-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Institutional Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    id="recovery-email"
                    type="email"
                    required
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    placeholder="rollno@nec.edu.in or faculty@nec.edu.in"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-[#1F4959]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-xl bg-[#0A192F] hover:bg-[#163359] text-white text-xs font-bold transition-all disabled:opacity-50"
              >
                {isSubmitting ? 'Dispatching Recovery Email...' : 'Send Recovery Link'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // 2. RESET PASSWORD FORM (When visiting recovery link)
  if (screen === 'reset-password') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-transparent">
        <div className="max-w-md w-full bg-white/90 dark:bg-[#0E2033]/90 backdrop-blur-2xl rounded-3xl p-8 border border-white/80 dark:border-white/10 shadow-[0_24px_60px_-15px_rgba(10,25,47,0.3),inset_0_1.5px_1px_0_rgba(255,255,255,0.8)]">
          <div className="flex items-center justify-between mb-4">
            <span className="text-[10px] font-mono uppercase tracking-wider text-amber-500 font-bold">
              Account Security
            </span>
            <BrandLogo variant="symbol" size="xs" className="h-6 w-auto" />
          </div>
          <h1 className="text-2xl font-bold font-serif-display text-[#0A192F] dark:text-white">
            Set New Password
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Enter a strong password (minimum 8 characters) for your Elite Track portal account.
          </p>

          {loginError && (
            <div role="alert" className="mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {loginError}
            </div>
          )}

          <form onSubmit={handleUpdatePassword} className="mt-6 space-y-4">
            <div>
              <label htmlFor="new-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={newResetPassword}
                  onChange={(e) => setNewResetPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full pl-4 pr-10 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-[#1F4959]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmResetPassword}
                  onChange={(e) => setConfirmResetPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full pl-4 pr-10 py-2.5 rounded-xl bg-white dark:bg-[#07131F] border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-[#1F4959]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-3 text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 rounded-xl bg-[#0A192F] hover:bg-[#163359] text-white text-xs font-bold transition-all disabled:opacity-50"
            >
              {isSubmitting ? 'Updating Credentials...' : 'Save New Password & Sign In'}
            </button>

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => onNavigateAuth('login')}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                Back to Sign In
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // 3. PROGRESSIVE 3D BOOK ONBOARDING (Codegalatta Style Physical Dossier)
  if (screen === 'onboarding') {
    const totalSteps = 4;
    const progressPct = calculateProgressPercentage(step, totalSteps);

    const platformsList = [
      { name: 'LeetCode', value: lcUrl, setter: setLcUrl, hint: 'https://leetcode.com/u/handle' },
      { name: 'Codeforces', value: cfUrl, setter: setCfUrl, hint: 'https://codeforces.com/profile/handle' },
      { name: 'CodeChef', value: ccUrl, setter: setCcUrl, hint: 'https://codechef.com/users/handle' },
      { name: 'GitHub', value: ghUrl, setter: setGhUrl, hint: 'https://github.com/handle' },
    ];

    return (
      <BookOnboardingScene
        step={step}
        setStep={setStep}
        totalSteps={totalSteps}
        progressPct={progressPct}
        name={name}
        setName={setName}
        rollNo={rollNo}
        setRollNo={setRollNo}
        batchYear={batchYear}
        setBatchYear={(val) => setBatchYear(val, true)}
        forumName={forumName}
        setForumName={setForumName}
        department={department}
        setDepartment={setDepartment}
        careerObjective={careerObjective}
        setCareerObjective={setCareerObjective}
        platformsList={platformsList}
        platformSyncData={platformSyncData}
        setPlatformSyncData={setPlatformSyncData}
        checkingPlatform={checkingPlatform}
        handleVerifyPlatform={handleVerifyPlatform}
        inAppEnabled={inAppEnabled}
        setInAppEnabled={setInAppEnabled}
        whatsappConsent={whatsappConsent}
        setWhatsappConsent={setWhatsappConsent}
        whatsappNumber={whatsappNumber}
        setWhatsappNumber={setWhatsappNumber}
        onboardingError={onboardingError}
        setOnboardingError={setOnboardingError}
        handleFinishOnboarding={handleFinishOnboarding}
        onReturnToLogin={() => onNavigateAuth('login')}
      />
    );
  }

  // 4. MAIN INSTITUTIONAL LOGIN SCREEN (The No Ctrl+V 3D Scene)
  return (
    <NoCtrlVLoginScene
      email={email}
      setEmail={setEmail}
      password={password}
      setPassword={setPassword}
      showPassword={showPassword}
      setShowPassword={setShowPassword}
      isSubmitting={isSubmitting}
      loginError={loginError}
      handleGoogleLogin={handleGoogleLogin}
      handleLoginSubmit={handleLoginSubmit}
      onNavigateForgotPassword={() => onNavigateAuth('forgot-password')}
      onNavigateOnboarding={() => {
        onSelectRole('student');
        setStep(1);
        onNavigateAuth('onboarding');
      }}
    />
  );
};
