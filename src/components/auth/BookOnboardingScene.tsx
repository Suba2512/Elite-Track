import React, { useState } from 'react';
import {
  GraduationCap,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  BookOpen,
  Bookmark,
  ShieldCheck,
  Check,
  User,
  Compass,
  Code2,
  Bell,
  Sparkles,
} from 'lucide-react';
import { PlatformSyncPreview } from '../../types';
import { BrandLogo } from '../common/BrandLogo';
import {
  DEFAULT_BATCH_YEAR,
  DEFAULT_FORUM_NAME,
  FORUM_OPTIONS,
  KNOWN_BATCH_YEARS,
} from '../../utils/batchUtils';

interface PlatformItem {
  name: string;
  value: string;
  setter: (val: string) => void;
  hint: string;
}

interface BookOnboardingSceneProps {
  step: number;
  setStep: (step: number | ((prev: number) => number)) => void;
  totalSteps: number;
  progressPct: number;
  name: string;
  setName: (val: string) => void;
  rollNo: string;
  setRollNo: (val: string) => void;
  batchYear?: string;
  setBatchYear?: (val: string) => void;
  forumName?: string;
  setForumName?: (val: string) => void;
  department: string;
  setDepartment: (val: string) => void;
  careerObjective: string;
  setCareerObjective: (val: string) => void;
  platformsList: PlatformItem[];
  platformSyncData: Record<string, PlatformSyncPreview>;
  setPlatformSyncData: React.Dispatch<React.SetStateAction<Record<string, PlatformSyncPreview>>>;
  checkingPlatform: string | null;
  handleVerifyPlatform: (name: string, url: string) => void;
  inAppEnabled: boolean;
  setInAppEnabled: (val: boolean) => void;
  whatsappConsent: boolean;
  setWhatsappConsent: (val: boolean) => void;
  whatsappNumber: string;
  setWhatsappNumber: (val: string) => void;
  onboardingError: string;
  setOnboardingError: (err: string) => void;
  handleFinishOnboarding: () => void;
  onReturnToLogin: () => void;
}

export const BookOnboardingScene: React.FC<BookOnboardingSceneProps> = ({
  step,
  setStep,
  totalSteps,
  progressPct,
  name,
  setName,
  rollNo,
  setRollNo,
  batchYear = DEFAULT_BATCH_YEAR,
  setBatchYear,
  forumName = DEFAULT_FORUM_NAME,
  setForumName,
  department,
  setDepartment,
  careerObjective,
  setCareerObjective,
  platformsList,
  platformSyncData,
  setPlatformSyncData,
  checkingPlatform,
  handleVerifyPlatform,
  inAppEnabled,
  setInAppEnabled,
  whatsappConsent,
  setWhatsappConsent,
  whatsappNumber,
  setWhatsappNumber,
  onboardingError,
  setOnboardingError,
  handleFinishOnboarding,
  onReturnToLogin,
}) => {
  // Flip animation direction tracking
  const [flipDirection, setFlipDirection] = useState<'forward' | 'backward'>('forward');

  const goToNextPage = () => {
    if (step === 1 && (!name.trim() || !rollNo.trim())) {
      setOnboardingError('Please enter your full name and college roll number.');
      return;
    }
    setOnboardingError('');
    setFlipDirection('forward');
    setStep((prev) => Math.min(prev + 1, totalSteps));
  };

  const goToPrevPage = () => {
    setOnboardingError('');
    setFlipDirection('backward');
    setStep((prev) => Math.max(prev - 1, 1));
  };

  const chapters = [
    { num: 'I', title: 'Identity & Roll Number', icon: User, desc: 'Institutional Student Registry' },
    { num: 'II', title: 'Department & Goal', icon: Compass, desc: 'Discipline & Placement Target' },
    { num: 'III', title: 'Coding Handles', icon: Code2, desc: 'Verified Competitive Profiles' },
    { num: 'IV', title: 'Directives & Dispatch', icon: Bell, desc: 'In-Portal & WhatsApp Alerts' },
  ];

  return (
    <div className="dark-input-surface min-h-screen relative overflow-hidden flex flex-col justify-center items-center px-3 sm:px-6 py-6 sm:py-10 bg-[#07070A] text-slate-100 selection:bg-amber-500/30">
      {/* Ambient Lighting & Warm Fluid Glows */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div
          className="absolute -top-32 left-1/2 -translate-x-1/2 w-[700px] h-[700px] rounded-full bg-gradient-to-b from-amber-500/15 via-yellow-600/8 to-transparent blur-[140px] animate-pulse"
          style={{ animationDuration: '8s' }}
        />
        <div className="absolute bottom-[-100px] right-1/4 w-[500px] h-[500px] rounded-full bg-amber-600/10 blur-[130px]" />
      </div>

      {/* Top Header Bar with App Name and Return Link */}
      <header className="absolute top-0 left-0 right-0 z-30 px-4 sm:px-8 py-3.5 sm:py-5 flex items-center justify-between select-none">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <BrandLogo variant="symbol" size="sm" theme="dark" className="h-9 w-auto" alt="Elite Track" />
          <div className="flex flex-col">
            <span className="text-base sm:text-lg font-black tracking-tight text-white font-serif-display leading-tight">
              ELITE TRACK
            </span>
            <span className="text-[10px] text-slate-400 font-mono tracking-tight hidden xs:inline leading-none mt-0.5">
              National Engineering College (Autonomous)
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onReturnToLogin}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0E0E14]/90 hover:bg-white/10 border border-amber-500/30 text-xs font-semibold text-amber-300 transition-all cursor-pointer shadow-[0_0_12px_rgba(245,158,11,0.2)]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Sign In</span>
        </button>
      </header>

      {/* 3D Physical Book Dossier Container */}
      <div
        className="relative z-10 w-full max-w-5xl mt-12 sm:mt-8 flex flex-col items-center"
        style={{ perspective: '1800px' }}
      >
        {/* Book Hardcover Frame */}
        <div className="w-full rounded-[28px] p-2.5 sm:p-5 bg-gradient-to-b from-[#10141d] via-[#0b0e14] to-[#06080c] border-2 border-amber-500/35 shadow-[0_35px_90px_rgba(0,0,0,0.92),inset_0_1.5px_1px_rgba(245,158,11,0.45)] relative">
          {/* Metallic Corner Ornaments */}
          <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-amber-400/60 rounded-tl pointer-events-none" />
          <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-amber-400/60 rounded-tr pointer-events-none" />
          <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-amber-400/60 rounded-bl pointer-events-none" />
          <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-amber-400/60 rounded-br pointer-events-none" />

          {/* Golden Ribbon Bookmark (Pendant) */}
          <div className="absolute -top-3 left-1/2 -translate-x-1/2 w-6 h-10 bg-gradient-to-b from-amber-400 via-amber-500 to-amber-600 rounded-b shadow-[0_4px_12px_rgba(245,158,11,0.6)] z-30 flex items-end justify-center pb-1">
            <span className="w-2 h-2 rounded-full bg-slate-950/40" />
          </div>

          {/* Two-Page Open Book Spread */}
          <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden bg-[#0A0D14] border border-white/5 relative">
            {/* LEFT PAGE: Institutional Dossier Index & Chapters (Desktop/Tablet) */}
            <div className="hidden lg:flex lg:col-span-5 p-6 sm:p-7 flex-col justify-between border-r border-white/10 bg-gradient-to-br from-[#0F141F] via-[#0B0F17] to-[#080B11] relative select-none">
              {/* Spine Inset Shadow */}
              <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-black/60 to-transparent pointer-events-none" />

              {/* Dossier Header */}
              <div>
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-[10px] font-bold uppercase tracking-wider mb-3">
                  <BookOpen className="w-3.5 h-3.5 text-amber-400" />
                  <span>Student Profile · Onboarding Guide</span>
                </div>

                <h2 className="text-xl font-bold font-serif-display text-white tracking-tight">
                  National Engineering College
                </h2>
                <p className="text-xs text-slate-400 mt-1 font-mono">
                  Autonomous · Kovilpatti · Estd. 1984
                </p>

                {/* Progress Ring & Step Tracker */}
                <div className="mt-5 p-3.5 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase font-mono text-slate-400 tracking-wider">
                      Completion Progress
                    </span>
                    <span className="text-sm font-bold text-amber-300 font-mono mt-0.5">
                      Step {step} of {totalSteps}
                    </span>
                  </div>
                  <div className="w-11 h-11 rounded-full border-2 border-amber-500/40 flex items-center justify-center font-mono text-xs font-bold text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.25)]">
                    {progressPct}%
                  </div>
                </div>

                {/* Chapters Index List */}
                <div className="mt-6 space-y-2.5 font-mono text-xs">
                  {chapters.map((ch, idx) => {
                    const chStep = idx + 1;
                    const isPassed = chStep < step;
                    const isCurrent = chStep === step;

                    return (
                      <div
                        key={ch.num}
                        className={`p-2.5 rounded-xl border transition-all flex items-center gap-3 ${isCurrent
                            ? 'bg-amber-500/15 border-amber-400/50 text-white shadow-[0_0_15px_rgba(245,158,11,0.2)]'
                            : isPassed
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-slate-300'
                              : 'bg-white/[0.02] border-white/5 text-slate-500'
                          }`}
                      >
                        <div
                          className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-[10px] ${isCurrent
                              ? 'bg-amber-500 text-slate-950 font-black'
                              : isPassed
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-white/5 text-slate-500'
                            }`}
                        >
                          {isPassed ? <Check className="w-3.5 h-3.5" /> : ch.num}
                        </div>
                        <div className="flex flex-col flex-1 leading-tight">
                          <span className={`text-[11px] font-bold ${isCurrent ? 'text-amber-300' : ''}`}>
                            {ch.title}
                          </span>
                          <span className="text-[9px] text-slate-400">{ch.desc}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Bottom Notice: The No-Ctrl+V Institutional Creed */}
              <div className="mt-6 pt-4 border-t border-white/10 flex items-center gap-2.5 text-[10px] text-amber-400/90 font-mono">
                <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Notice: All coding handles verified against institutional placement registry. Zero copy-paste policy.</span>
              </div>
            </div>

            {/* RIGHT PAGE: The Turning 3D Interactive Leaf */}
            <div
              key={step}
              className={`lg:col-span-7 p-5 sm:p-8 flex flex-col justify-between bg-gradient-to-bl from-[#131722] via-[#0E121B] to-[#0A0D14] relative ${flipDirection === 'forward' ? 'animate-book-flip-forward' : 'animate-book-flip-backward'
                }`}
            >
              {/* Spine Crease Shadow (Left edge on desktop) */}
              <div className="hidden lg:block absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-black/60 to-transparent pointer-events-none" />

              {/* Top Page Breadcrumb on Mobile */}
              <div className="lg:hidden flex items-center justify-between pb-3 mb-3 border-b border-white/10 select-none">
                <span className="text-[10px] font-mono text-amber-400 font-bold uppercase tracking-wider">
                  Chapter {step} of {totalSteps} · {progressPct}% Complete
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  NEC Student Profile
                </span>
              </div>

              {/* Page Content Header */}
              <div>
                <div className="flex items-center justify-between mb-1 select-none">
                  <span className="text-[11px] font-mono uppercase tracking-widest text-amber-400 font-bold">
                    Chapter {step === 1 ? 'I' : step === 2 ? 'II' : step === 3 ? 'III' : 'IV'}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500 uppercase">
                    Page 0{step} // 04
                  </span>
                </div>

                <h1 className="text-xl sm:text-2xl font-bold font-serif-display text-white tracking-tight">
                  {step === 1 && 'Personal Information'}
                  {step === 2 && 'Academic Discipline & Placement Target'}
                  {step === 3 && 'Coding Platform Handles & Repositories'}
                  {step === 4 && 'Notification Directives & Signature'}
                </h1>
                <p className="text-xs text-slate-400 mt-1">
                  {step === 1 && 'Provide your institutional credentials for verifiable placement ranking.'}
                  {step === 2 && 'Specify your engineering branch and placement career aspiration.'}
                  {step === 3 && 'Sync competitive coding profiles for automated verification.'}
                  {step === 4 && 'Authorize placement mentor notices and official WhatsApp dispatch.'}
                </p>

                {/* Error Banner */}
                {onboardingError && (
                  <div
                    role="alert"
                    className="mt-3.5 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2"
                  >
                    <span className="font-bold">Notice:</span>
                    <span>{onboardingError}</span>
                  </div>
                )}

                {/* Step 1: Personal Info */}
                {step === 1 && (
                  <div className="mt-5 space-y-4 text-xs font-mono">
                    <div>
                      <label htmlFor="book-onb-name" className="block font-semibold text-slate-300 mb-1.5">
                        Full Name (as registered in College Roll)
                      </label>
                      <input
                        id="book-onb-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Ananya Sundaram"
                        className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-slate-700/80 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-400 placeholder:text-slate-600 transition-all"
                      />
                    </div>

                    <div>
                      <label htmlFor="book-onb-roll" className="block font-semibold text-slate-300 mb-1.5">
                        College Roll Number
                      </label>
                      <input
                        id="book-onb-roll"
                        type="text"
                        required
                        value={rollNo}
                        onChange={(e) => setRollNo(e.target.value)}
                        placeholder="e.g. 25CS001 or 26CS045"
                        className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-slate-700/80 text-white font-mono text-xs uppercase focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-400 placeholder:text-slate-600 transition-all"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label htmlFor="book-onb-batch" className="block font-semibold text-slate-300 mb-1.5">
                          Academic Batch Window
                        </label>
                        <select
                          id="book-onb-batch"
                          value={batchYear}
                          onChange={(e) => setBatchYear?.(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-slate-700/80 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-400 transition-all cursor-pointer"
                        >
                          {KNOWN_BATCH_YEARS.map((b) => (
                            <option key={b} value={b}>
                              Batch {b}
                            </option>
                          ))}
                        </select>
                        <p className="text-[10px] text-slate-500 mt-1">
                          Auto-detected from roll prefix (e.g. 25CS → 2025 - 2029, 26CS → 2026 - 2030)
                        </p>
                      </div>

                      <div>
                        <label htmlFor="book-onb-forum" className="block font-semibold text-slate-300 mb-1.5">
                          Forum / Cohort Wing
                        </label>
                        <select
                          id="book-onb-forum"
                          value={forumName}
                          onChange={(e) => setForumName?.(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 border border-slate-700/80 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-400 transition-all cursor-pointer"
                        >
                          {FORUM_OPTIONS.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>
                        <p className="text-[10px] text-slate-500 mt-1">
                          Separates leaderboards & directives by forum
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 2: Academic & Career */}
                {step === 2 && (
                  <div className="mt-5 space-y-4 text-xs font-mono">
                    <div>
                      <label htmlFor="book-onb-dept" className="block font-semibold text-slate-300 mb-1.5">
                        Academic Department
                      </label>
                      <select
                        id="book-onb-dept"
                        value={department}
                        onChange={(e) => setDepartment(e.target.value)}
                        className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-slate-700/80 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-400 transition-all cursor-pointer"
                      >
                        <option value="">Select your academic department</option>
                        <option value="Computer Science & Engineering">Computer Science & Engineering</option>
                        <option value="Information Technology">Information Technology</option>
                        <option value="Artificial Intelligence & Data Science">Artificial Intelligence & Data Science</option>
                        <option value="Electronics & Communication Engineering">Electronics & Communication Engineering</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="book-onb-objective" className="block font-semibold text-slate-300 mb-1.5">
                        Career Objective & Target Placement Role
                      </label>
                      <textarea
                        id="book-onb-objective"
                        rows={3}
                        value={careerObjective}
                        onChange={(e) => setCareerObjective(e.target.value)}
                        placeholder="e.g. Aiming for Product Engineering role at Tier-1 tech firm specializing in distributed systems and algorithms."
                        className="w-full px-4 py-2.5 rounded-xl bg-black/40 border border-slate-700/80 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-400 placeholder:text-slate-600 transition-all"
                      />
                    </div>
                  </div>
                )}

                {/* Step 3: Coding Platforms */}
                {step === 3 && (
                  <div className="mt-4 space-y-3">
                    <p className="text-[11px] text-slate-400 font-mono">
                      Link LeetCode, Codeforces, or GitHub now. You can add CodeChef and other platforms from your profile after onboarding.
                    </p>

                    <div className="space-y-2.5 max-h-[310px] overflow-y-auto pr-1">
                      {platformsList.map((item) => {
                        const sync = platformSyncData[item.name];
                        const isChecking = checkingPlatform === item.name;

                        return (
                          <div
                            key={item.name}
                            className="p-3 rounded-xl bg-black/40 border border-white/10 space-y-2"
                          >
                            <div className="flex items-center justify-between text-xs font-mono">
                              <span className="font-bold text-amber-300">{item.name}</span>
                              {sync?.verified && (
                                <span className="text-[10px] font-semibold text-emerald-400 flex items-center gap-1">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>
                                    {sync.solvedCount} {item.name === 'GitHub' ? 'repos' : 'solved'}
                                  </span>
                                </span>
                              )}
                            </div>

                            <div className="flex gap-2">
                              <input
                                id={`book-plat-${item.name}`}
                                type="text"
                                value={item.value}
                                placeholder={item.hint}
                                onChange={(e) => item.setter(e.target.value)}
                                className="flex-1 px-3 py-1.5 rounded-lg bg-black/60 border border-slate-700/80 text-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                              />
                              <button
                                type="button"
                                disabled={isChecking}
                                onClick={() => handleVerifyPlatform(item.name, item.value)}
                                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-300 text-xs font-semibold disabled:opacity-50 transition-all cursor-pointer"
                              >
                                {isChecking ? 'Verifying...' : 'Verify'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Step 4: Notification Consent */}
                {step === 4 && (
                  <div className="mt-5 space-y-3.5 text-xs font-mono">
                    <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={inAppEnabled}
                          onChange={(e) => setInAppEnabled(e.target.checked)}
                          className="mt-1 rounded accent-amber-500 cursor-pointer"
                        />
                        <div>
                          <span className="text-xs font-bold text-white block">
                            In-Portal Directive & Opportunity Notices
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Receive notifications when placement cell publishes directives, approved contests, or mock test results.
                          </span>
                        </div>
                      </label>
                    </div>

                    <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={whatsappConsent}
                          onChange={(e) => setWhatsappConsent(e.target.checked)}
                          className="mt-1 rounded accent-amber-500 cursor-pointer"
                        />
                        <div>
                          <span className="text-xs font-bold text-white block">
                            WhatsApp Broadcast Dispatch (Opt-In)
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Eligible high-priority recruitment opportunities and coding drive updates delivered straight to mobile.
                          </span>
                        </div>
                      </label>

                      {whatsappConsent && (
                        <div className="mt-2 pt-2 border-t border-white/10">
                          <label htmlFor="book-wa" className="block text-[11px] font-semibold text-slate-300 mb-1">
                            WhatsApp Mobile Number
                          </label>
                          <input
                            id="book-wa"
                            type="tel"
                            value={whatsappNumber}
                            onChange={(e) => setWhatsappNumber(e.target.value)}
                            placeholder="e.g. 9840122104"
                            className="w-full px-3 py-1.5 rounded-lg bg-black/60 border border-slate-700/80 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Physical Page Footer Controls */}
              <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between select-none">
                {step > 1 ? (
                  <button
                    type="button"
                    onClick={goToPrevPage}
                    className="px-4 py-2 rounded-xl border border-slate-700 bg-white/5 hover:bg-white/10 text-white text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Previous Page</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onReturnToLogin}
                    className="px-3 py-2 rounded-xl text-slate-400 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Sign In</span>
                  </button>
                )}

                {step < totalSteps ? (
                  <button
                    type="button"
                    onClick={goToNextPage}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 text-xs font-black flex items-center gap-2 shadow-[0_0_16px_rgba(245,158,11,0.4)] transition-all cursor-pointer"
                  >
                    <span>Turn Page</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleFinishOnboarding}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950 text-xs font-black flex items-center gap-2 shadow-[0_0_18px_rgba(16,185,129,0.4)] transition-all cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-slate-950" />
                    <span>Complete Profile Setup</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
