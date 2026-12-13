import React, { useEffect, useState } from 'react';
import { AuthScreen, CodingPlatformProfile, PlatformSyncPreview, StudentRecord } from '../types';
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
  isSupabaseConfigured,
  supabase,
} from '../utils/supabaseClient';
import { NoCtrlVLoginScene } from './auth/NoCtrlVLoginScene';
import { BookOnboardingScene } from './auth/BookOnboardingScene';
import { BrandLogo } from './common/BrandLogo';
import { triggerParticleFeedback } from './common/UxEnhancements';

interface AuthAndOnboardingProps {
  screen: Exclude<AuthScreen, 'authenticated'>;
  onNavigateAuth: (next: AuthScreen) => void;
  student: StudentRecord;
  onUpdateStudent: (updated: StudentRecord) => void;
  onTriggerToast: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export const AuthAndOnboarding: React.FC<AuthAndOnboardingProps> = ({
  screen,
  onNavigateAuth,
  student,
  onUpdateStudent,
  onTriggerToast,
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loginError, setLoginError] = useState('');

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

  const [onboardingError, setOnboardingError] = useState('');
  const departmentDraftKey = `elite_track_onboarding_dept_${student.id}`;
  const [department, setDepartmentState] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem(departmentDraftKey) || student.department || '';
    }
    return student.department || '';
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setDepartmentState(
      localStorage.getItem(departmentDraftKey) || student.department || ''
    );
  }, [departmentDraftKey, student.department]);
  const setDepartment = (val: string) => {
    setDepartmentState(val);
    setOnboardingError('');
    if (typeof window !== 'undefined') localStorage.setItem(departmentDraftKey, val);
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
    if (!department.trim()) {
      setOnboardingError('Please select your academic department before finishing setup.');
      setStep(2);
      return;
    }

    const lcData = platformSyncData['LeetCode'];
    const cfData = platformSyncData['Codeforces'];
    const ghData = platformSyncData['GitHub'];
    const linkedAt = new Date().toISOString();
    const lcHandle = lcData?.handle || extractHandle('LeetCode', lcUrl);
    const cfHandle = cfData?.handle || extractHandle('Codeforces', cfUrl);

    const coreProfiles: CodingPlatformProfile[] = [
      {
        id: 'plat-lc',
        platform: 'LeetCode',
        handle: lcHandle,
        url: lcUrl,
        linkedAt: lcHandle ? linkedAt : undefined,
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
        handle: cfHandle,
        url: cfUrl,
        linkedAt: cfHandle ? linkedAt : undefined,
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
      localStorage.removeItem(departmentDraftKey);
      localStorage.removeItem('elite_track_onboarding_dept');
      localStorage.removeItem('elite_track_onboarding_career');
      localStorage.removeItem('elite_track_draft_lc');
      localStorage.removeItem('elite_track_draft_cf');
      localStorage.removeItem('elite_track_draft_cc');
      localStorage.removeItem('elite_track_draft_cc_count');
      localStorage.removeItem('elite_track_draft_gh');
    }

    triggerParticleFeedback();
    onTriggerToast('success', 'Profile Initialized', 'Welcome to your placement preparation workspace.');
    onNavigateAuth('authenticated');
  };

  // PROGRESSIVE 3D BOOK ONBOARDING (Codegalatta Style Physical Dossier)
  if (screen === 'onboarding') {
    const totalSteps = 4;
    const progressPct = calculateProgressPercentage(step, totalSteps);

    const platformsList = [
      { name: 'LeetCode', value: lcUrl, setter: setLcUrl, hint: 'https://leetcode.com/u/handle' },
      { name: 'Codeforces', value: cfUrl, setter: setCfUrl, hint: 'https://codeforces.com/profile/handle' },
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
      isSubmitting={isSubmitting}
      loginError={loginError}
      handleGoogleLogin={handleGoogleLogin}
    />
  );
};
