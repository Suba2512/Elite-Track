import React, { useState, useEffect } from 'react';
import { Sparkles, X, ChevronRight, ChevronLeft, CheckCircle2, Award, Zap, Code2, Bell, Calendar } from 'lucide-react';

interface FeatureCloudGuideProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateTab?: (tab: string) => void;
}

interface TourStep {
  title: string;
  badge: string;
  description: string;
  highlight: string;
  icon: React.ReactNode;
  actionText?: string;
  actionTab?: string;
}

export const FeatureCloudGuide: React.FC<FeatureCloudGuideProps> = ({ isOpen, onClose, onNavigateTab }) => {
  const [currentStep, setCurrentStep] = useState(0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && currentStep < steps.length - 1) setCurrentStep((prev) => prev + 1);
      if (e.key === 'ArrowLeft' && currentStep > 0) setCurrentStep((prev) => prev - 1);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, currentStep]);

  if (!isOpen) return null;

  const steps: TourStep[] = [
    {
      title: 'Welcome to Elite Track',
      badge: 'Official Portal Tour',
      description:
        'Your centralized placement intelligence platform designed specifically for our elite engineering batch. Everything is clean, verified, and strictly organized.',
      highlight: '17 Students · Department Mentors · Real-Time Tracking',
      icon: (
        <div className="w-12 h-12 rounded-2xl bg-[#1F4959]/10 dark:bg-white/10 text-[#1F4959] dark:text-[#CFE0E3] flex items-center justify-center">
          <Sparkles className="w-6 h-6 text-[#C9825B]" />
        </div>
      ),
    },
    {
      title: 'Connected Coding Platforms & Live Sync',
      badge: 'Coding Intelligence',
      description:
        'Tap any connected coding platform on your dashboard to inspect your live performance across LeetCode, Codeforces, CodeChef, and GitHub Repositories. You can also manually adjust or refresh any platform if APIs are restricted.',
      highlight: 'Weighted Score Algorithm: Codeforces (×2) · CodeChef (×1) · LeetCode',
      icon: (
        <div className="w-12 h-12 rounded-2xl bg-[#D9A441]/10 text-[#D9A441] flex items-center justify-center">
          <Code2 className="w-6 h-6" />
        </div>
      ),
      actionText: 'View Connected Platforms',
      actionTab: 'home',
    },
    {
      title: 'Faculty & HOD Directives',
      badge: 'Weekly Goals',
      description:
        'Placement mentors issue targeted DSA problem sets, mock assessments, and system design directives. Review deadlines, submit your annotated GitHub solution links, and receive feedback.',
      highlight: 'Direct WhatsApp pings when new directives are assigned.',
      icon: (
        <div className="w-12 h-12 rounded-2xl bg-[#1F4959]/15 text-[#1F4959] dark:text-[#CFE0E3] flex items-center justify-center">
          <Zap className="w-6 h-6 text-[#1F4959] dark:text-[#CFE0E3]" />
        </div>
      ),
      actionText: 'Check Active Directives',
      actionTab: 'commands',
    },
    {
      title: 'Opportunity Hub & WhatsApp Broadcasts',
      badge: 'Contests & Hackathons',
      description:
        'Explore verified hiring challenges, national hackathons (Smart India Hackathon, Flipkart GRiD, Google Girl Hackathon), and contest schedules. Verified events trigger instant WhatsApp alerts to your mobile number.',
      highlight: 'Approved by Department Placement Mentors before broadcast.',
      icon: (
        <div className="w-12 h-12 rounded-2xl bg-[#C9825B]/15 text-[#C9825B] flex items-center justify-center">
          <Bell className="w-6 h-6 text-[#C9825B]" />
        </div>
      ),
      actionText: 'Explore Opportunities',
      actionTab: 'opportunities',
    },
    {
      title: 'Month-Wise Technical Showcase',
      badge: 'Portfolio Ready',
      description:
        'Easily record your technical papers, hackathon wins, open-source pull requests, and certifications organized month-by-month to keep your placement resume continuously updated.',
      highlight: 'Custom Career Objectives & Verified Portfolio Badges.',
      icon: (
        <div className="w-12 h-12 rounded-2xl bg-[#2E6F5E]/15 text-[#2E6F5E] flex items-center justify-center">
          <Calendar className="w-6 h-6 text-[#2E6F5E]" />
        </div>
      ),
      actionText: 'Open Profile Showcase',
      actionTab: 'profile',
    },
  ];

  const current = steps[currentStep];

  const handleComplete = () => {
    localStorage.setItem('elite_track_guided_tour_done', 'true');
    onClose();
  };

  const handleAction = (tab?: string) => {
    handleComplete();
    if (tab && onNavigateTab) {
      onNavigateTab(tab);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm transition-opacity">
      {/* Animating Floating Cloud Card Container */}
      <div className="relative w-full max-w-lg animate-cloud-float">
        {/* Cute Cloud Decorative Glow */}
        <div className="absolute -top-12 -left-8 w-36 h-36 bg-[#CFE0E3]/50 dark:bg-[#1F4959]/40 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute -bottom-8 -right-8 w-44 h-44 bg-[#E8D8C3]/50 dark:bg-[#0b2b3c]/60 rounded-full blur-2xl pointer-events-none" />

        {/* Cloud-styled Body */}
        <div className="relative glass-modal rounded-[32px] p-6 sm:p-8 border border-white/80 dark:border-white/15 shadow-2xl overflow-hidden bg-gradient-to-b from-white/95 to-[#F6F1E9]/95 dark:from-[#0b2b3c]/95 dark:to-[#011425]/95">
          {/* Cloud Bubble Top Header Decor */}
          <div className="flex items-center justify-between pb-4 border-b border-[#1F4959]/10 dark:border-white/10">
            <div className="flex items-center gap-2">
              <span className="text-2xl" role="img" aria-label="Cute cloud">
                ☁️
              </span>
              <span className="text-xs font-bold uppercase tracking-wider text-[#C9825B] bg-[#C9825B]/10 px-2.5 py-0.5 rounded-full">
                {current.badge}
              </span>
            </div>

            <button
              type="button"
              onClick={handleComplete}
              className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5C7C89] transition-colors"
              aria-label="Close feature tour"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Step Body */}
          <div className="py-6 space-y-4">
            <div className="flex items-start gap-4">
              {current.icon}
              <div className="space-y-1">
                <h3 className="text-xl sm:text-2xl font-bold font-serif-display text-[#1F4959] dark:text-[#F6F1E9]">
                  {current.title}
                </h3>
                <p className="text-xs text-[#5C7C89]">Step {currentStep + 1} of {steps.length}</p>
              </div>
            </div>

            <p className="text-sm leading-relaxed text-[#242424] dark:text-[#CFE0E3]">
              {current.description}
            </p>

            <div className="p-3 rounded-2xl bg-[#1F4959]/5 dark:bg-white/5 border border-[#1F4959]/10 text-xs text-[#1F4959] dark:text-[#CFE0E3] flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-[#2E6F5E] shrink-0" />
              <span>{current.highlight}</span>
            </div>
          </div>

          {/* Navigation Controls & Dot Indicators */}
          <div className="pt-4 border-t border-[#1F4959]/10 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
            {/* Step Dots */}
            <div className="flex items-center gap-1.5">
              {steps.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setCurrentStep(idx)}
                  className={`h-2 rounded-full transition-all ${
                    idx === currentStep
                      ? 'w-6 bg-[#C9825B]'
                      : 'w-2 bg-[#1F4959]/20 dark:bg-white/20 hover:bg-[#1F4959]/40'
                  }`}
                  aria-label={`Go to step ${idx + 1}`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
              {currentStep > 0 && (
                <button
                  type="button"
                  onClick={() => setCurrentStep((prev) => prev - 1)}
                  className="px-3 py-2 rounded-xl border border-[#1F4959]/20 text-xs font-semibold text-[#1F4959] dark:text-[#CFE0E3] hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex items-center gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              )}

              {currentStep < steps.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentStep((prev) => prev + 1)}
                  className="px-4 py-2 rounded-xl bg-[#1F4959] hover:bg-[#163744] text-white text-xs font-bold transition-all shadow-md flex items-center gap-1.5"
                >
                  <span>Next Feature</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAction(current.actionTab)}
                  className="px-5 py-2 rounded-xl bg-[#C9825B] hover:bg-[#b5734d] text-white text-xs font-bold transition-all shadow-md flex items-center gap-1.5"
                >
                  <span>Start Exploring!</span>
                  <Award className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Quick Skip Footnote */}
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={handleComplete}
              className="text-[11px] text-[#5C7C89] hover:underline"
            >
              Skip tour & don&apos;t show again
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
