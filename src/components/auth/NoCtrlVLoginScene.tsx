import React, { useState, useEffect } from 'react';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  UserCheck,
  ShieldAlert,
  GraduationCap,
  Zap,
} from 'lucide-react';

interface NoCtrlVLoginSceneProps {
  email: string;
  setEmail: (val: string) => void;
  password: string;
  setPassword: (val: string) => void;
  showPassword: boolean;
  setShowPassword: (val: boolean) => void;
  isSubmitting: boolean;
  loginError: string;
  handleGoogleLogin: () => void;
  handleLoginSubmit: (e: React.FormEvent) => void;
  onNavigateForgotPassword: () => void;
  onNavigateOnboarding: () => void;
}

export const NoCtrlVLoginScene: React.FC<NoCtrlVLoginSceneProps> = ({
  email,
  setEmail,
  password,
  setPassword,
  showPassword,
  setShowPassword,
  isSubmitting,
  loginError,
  handleGoogleLogin,
  handleLoginSubmit,
  onNavigateForgotPassword,
  onNavigateOnboarding,
}) => {
  // Cinematic zoom-out transition state: 'macro' -> 'zoomed'
  const [isZoomedOut, setIsZoomedOut] = useState(false);

  useEffect(() => {
    // Start zoomed into the macro keycap, then dolly out smoothly
    const timer = setTimeout(() => {
      setIsZoomedOut(true);
    }, 450);
    return () => clearTimeout(timer);
  }, []);

  // Standard QWERTY Layout Keys (Only left Ctrl and V are missing)
  const row1 = ['~', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '+', 'Delete'];
  const row2 = ['Tab', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '[', ']', '\\'];
  const row3 = ['Caps', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';', "'", 'Return'];
  const row4 = ['Shift', 'Z', 'X', 'C', '__MISSING_V__', 'B', 'N', 'M', ',', '.', '/', 'Shift'];
  const row5 = ['__MISSING_CTRL__', 'Win', 'Alt', 'SPACEBAR', 'Alt', 'Fn', 'Ctrl'];

  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col justify-center items-center px-4 pt-16 pb-4 sm:pb-6 bg-[#07070A] text-slate-100 selection:bg-amber-500/30">
      {/* Ambient Fluid Glows for Liquid Glass Refraction */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0" aria-hidden="true">
        <div
          className="absolute -top-32 left-1/2 -translate-x-1/2 w-[680px] h-[680px] rounded-full bg-gradient-to-b from-amber-500/18 via-yellow-600/8 to-transparent blur-[140px] animate-pulse"
          style={{ animationDuration: '7s' }}
        />
        <div
          className="absolute bottom-[-100px] left-1/4 w-[500px] h-[500px] rounded-full bg-amber-600/12 blur-[120px]"
        />
      </div>

      {/* Top Header Bar with App Name in Left Corner */}
      <header className="absolute top-0 left-0 right-0 z-30 px-4 sm:px-8 py-3.5 sm:py-5 flex items-center justify-between pointer-events-auto select-none">
        <div className="flex items-center gap-2.5 sm:gap-3">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-amber-400 via-amber-500 to-amber-600 flex items-center justify-center shadow-[0_0_18px_rgba(245,158,11,0.45)] border border-amber-300/60">
            <span className="text-slate-950 font-black font-serif-display text-sm sm:text-base tracking-tight">ET</span>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-black tracking-tight text-white font-serif-display leading-tight">
                ELITE TRACK
              </span>
              <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold border border-amber-400/30 tracking-wider uppercase">
                PRO
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-mono tracking-tight hidden xs:inline leading-none mt-0.5">
              National Engineering College (Autonomous)
            </span>
          </div>
        </div>

        {/* Institutional Pill on Right Corner */}
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0E0E14]/90 border border-amber-500/30 shadow-[0_0_12px_rgba(245,158,11,0.2)]">
          <GraduationCap className="w-3.5 h-3.5 text-amber-400" />
          <span className="text-[11px] font-bold text-slate-200 tracking-wide hidden sm:inline">
            National Engineering College
          </span>
          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 font-bold border border-amber-400/30">
            Kovilpatti
          </span>
        </div>
      </header>

      {/* Interactive 3D Stage (Camera Dolly Zoom-Out Sequence) */}
      <div
        className="relative z-10 w-full max-w-5xl flex flex-col items-center"
        style={{ perspective: '1200px' }}
      >
        {/* 3D Mechanical Keyboard Deck */}
        <div
          className="w-full transition-all duration-[2800ms] ease-[cubic-bezier(0.2,1,0.35,1)] select-none pointer-events-none"
          style={{
            transform: isZoomedOut
              ? 'scale(1) translateY(0) rotateX(10deg)'
              : 'scale(2.4) translateY(24%) rotateX(16deg)',
            opacity: isZoomedOut ? 1 : 0.65,
            filter: isZoomedOut ? 'blur(0px)' : 'blur(2px)',
          }}
        >
          {/* Mechanical Keyboard Chassis */}
          <div className="relative mx-auto rounded-3xl p-3 sm:p-5 bg-gradient-to-b from-[#121218] via-[#0D0D12] to-[#07070B] border border-amber-500/30 shadow-[0_30px_70px_rgba(0,0,0,0.9),inset_0_1px_1px_rgba(255,255,255,0.15)]">
            {/* Top Keyboard Deck Header Bar */}
            <div className="flex items-center justify-between pb-2.5 px-2 border-b border-white/5 mb-3 text-[10px] font-mono text-slate-400">
              <span className="text-slate-400 font-semibold tracking-wider uppercase">
                NEC Autonomous Placement & Coding Engine
              </span>
              <span className="text-amber-400/90 font-bold tracking-wide">
                AUTHENTIC PROBLEM SOLVING
              </span>
            </div>

            {/* Keyboard Rows Container (Straight-On Orthogonal Grid) */}
            <div className="space-y-1.5 sm:space-y-2 text-xs font-mono font-bold">
              {/* Row 1 */}
              <div className="flex gap-1 sm:gap-1.5 justify-between">
                {row1.map((k) => (
                  <div
                    key={k}
                    className="flex-1 h-7 sm:h-9 rounded-lg bg-[#181822] border border-white/10 text-slate-400 flex items-center justify-center text-[10px] sm:text-xs shadow-[0_2px_0_rgba(0,0,0,0.8)]"
                  >
                    {k}
                  </div>
                ))}
              </div>

              {/* Row 2 */}
              <div className="flex gap-1 sm:gap-1.5 justify-between">
                {row2.map((k) => (
                  <div
                    key={k}
                    className={`h-7 sm:h-9 rounded-lg bg-[#181822] border border-white/10 text-slate-300 flex items-center justify-center text-[10px] sm:text-xs shadow-[0_2px_0_rgba(0,0,0,0.8)] ${
                      k === 'Tab' || k === '\\' ? 'flex-[1.5]' : 'flex-1'
                    }`}
                  >
                    {k}
                  </div>
                ))}
              </div>

              {/* Row 3 */}
              <div className="flex gap-1 sm:gap-1.5 justify-between">
                {row3.map((k) => (
                  <div
                    key={k}
                    className={`h-7 sm:h-9 rounded-lg bg-[#181822] border border-white/10 text-slate-300 flex items-center justify-center text-[10px] sm:text-xs shadow-[0_2px_0_rgba(0,0,0,0.8)] ${
                      k === 'Caps' || k === 'Return' ? 'flex-[1.7]' : 'flex-1'
                    }`}
                  >
                    {k}
                  </div>
                ))}
              </div>

              {/* Row 4 (Contains the MISSING 'V' Key) */}
              <div className="flex gap-1 sm:gap-1.5 justify-between items-center">
                {row4.map((k, idx) => {
                  if (k === '__MISSING_V__') {
                    return (
                      <div
                        key="missing-v"
                        className="flex-1 h-8 sm:h-10 rounded-lg bg-amber-500/20 border-2 border-dashed border-amber-400 flex flex-col items-center justify-center relative shadow-[0_0_18px_rgba(245,158,11,0.6)] animate-pulse"
                        title="V key extracted: Code must be written, not pasted."
                      >
                        {/* Exposed Golden Mechanical Switch Stem (+) */}
                        <div className="w-3 h-3 text-amber-400 flex items-center justify-center font-black text-sm">
                          +
                        </div>
                        <span className="text-[8px] font-black tracking-tighter text-amber-300 uppercase leading-none">
                          No 'V'
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={`${k}-${idx}`}
                      className={`h-7 sm:h-9 rounded-lg bg-[#181822] border border-white/10 text-slate-300 flex items-center justify-center text-[10px] sm:text-xs shadow-[0_2px_0_rgba(0,0,0,0.8)] ${
                        k === 'Shift' ? 'flex-[2.2]' : 'flex-1'
                      }`}
                    >
                      {k}
                    </div>
                  );
                })}
              </div>

              {/* Row 5 (Contains the MISSING 'Ctrl' Key) */}
              <div className="flex gap-1 sm:gap-1.5 justify-between items-center">
                {row5.map((k, idx) => {
                  if (k === '__MISSING_CTRL__') {
                    return (
                      <div
                        key="missing-ctrl"
                        className="flex-[1.5] h-8 sm:h-10 rounded-lg bg-amber-500/20 border-2 border-dashed border-amber-400 flex flex-col items-center justify-center relative shadow-[0_0_18px_rgba(245,158,11,0.6)] animate-pulse"
                        title="Ctrl key extracted: Zero paste shortcut."
                      >
                        {/* Exposed Golden Mechanical Switch Stem (+) */}
                        <div className="w-3 h-3 text-amber-400 flex items-center justify-center font-black text-sm">
                          +
                        </div>
                        <span className="text-[8px] font-black tracking-tighter text-amber-300 uppercase leading-none">
                          No Ctrl
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={`${k}-${idx}`}
                      className={`h-7 sm:h-9 rounded-lg bg-[#181822] border border-white/10 text-slate-300 flex items-center justify-center text-[10px] sm:text-xs shadow-[0_2px_0_rgba(0,0,0,0.8)] ${
                        k === 'SPACEBAR' ? 'flex-[5] bg-[#222230] text-amber-300/80' : 'flex-[1.2]'
                      }`}
                    >
                      {k === 'SPACEBAR' ? '— AUTHENTIC CODING SPACE —' : k}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Micro Badge Between Missing Keys */}
            <div className="mt-3 pt-2 border-t border-white/5 flex items-center justify-between text-[10px] text-slate-500 font-mono">
              <span className="flex items-center gap-1 text-amber-400/90 font-bold">
                <Zap className="w-3 h-3 text-amber-400" />
                <span>Notice: Left [Ctrl] and [V] keys pulled out by institutional design.</span>
              </span>
              <span className="hidden sm:inline text-slate-400">
                CSE · IT · AI&DS Placement Platform
              </span>
            </div>
          </div>
        </div>

        {/* 3D Floating Liquid-Glass Login Card */}
        <div
          className="w-full max-w-md mx-auto -mt-12 sm:-mt-16 md:-mt-20 lg:-mt-22 relative z-30 transition-all duration-[1200ms] delay-[600ms] ease-[cubic-bezier(0.2,1,0.35,1)]"
          style={{
            transform: isZoomedOut ? 'translateY(0)' : 'translateY(30px)',
            opacity: isZoomedOut ? 1 : 0,
          }}
        >
          <div
            className={`p-5 sm:p-6 rounded-3xl bg-[#0A0A0F]/90 backdrop-blur-2xl border border-amber-500/40 shadow-[0_25px_80px_rgba(0,0,0,0.85),inset_0_1px_1px_rgba(245,158,11,0.35)] ${
              isZoomedOut ? 'animate-liquid-float' : ''
            }`}
          >
            {/* Login Card Header */}
            <div className="mb-3.5 sm:mb-4 text-center">
              <div className="w-9 h-9 mx-auto rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shadow-[0_0_14px_rgba(245,158,11,0.3)] mb-2">
                <span className="text-amber-400 font-serif-display font-black text-base">ET</span>
              </div>
              <h2 className="text-lg sm:text-xl font-bold font-serif-display text-white tracking-tight">
                Institutional Portal Login
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Authentic coding & placement intelligence portal for NEC Cadets & Faculty.
              </p>
            </div>

            {/* Error Notification Alert */}
            {loginError && (
              <div
                role="alert"
                className="mb-3 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 text-rose-400" />
                <span>{loginError}</span>
              </div>
            )}

            {/* Google Authentication Button */}
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={isSubmitting}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-700/80 bg-white/5 hover:bg-white/10 text-white text-xs font-bold transition-all flex items-center justify-center gap-3 shadow-sm disabled:opacity-50 cursor-pointer group"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Continue with College Google Account</span>
            </button>

            {/* Divider */}
            <div className="relative flex py-2.5 items-center">
              <div className="flex-grow border-t border-white/10" />
              <span className="flex-shrink mx-3 text-[10px] font-mono text-slate-500 uppercase">
                or institutional credentials
              </span>
              <div className="flex-grow border-t border-white/10" />
            </div>

            {/* Email / Password Form */}
            <form onSubmit={handleLoginSubmit} className="space-y-3 text-xs">
              <div>
                <label htmlFor="login-email" className="block font-semibold text-slate-300 mb-1">
                  Institutional Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@nec.edu.in"
                    className="w-full pl-10 pr-4 py-2 rounded-xl bg-black/40 border border-slate-700/80 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-400 placeholder:text-slate-600 transition-all"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="font-semibold text-slate-300">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={onNavigateForgotPassword}
                    className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer text-[11px]"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-10 py-2 rounded-xl bg-black/40 border border-slate-700/80 text-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 focus:border-amber-400 placeholder:text-slate-600 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-300 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Glowing Amber Glass Submit Button */}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50 shadow-[0_4px_18px_rgba(245,158,11,0.4),inset_0_1px_1px_rgba(255,255,255,0.7)] cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-slate-950" />
                <span>{isSubmitting ? 'Authenticating...' : 'Sign In to Workspace'}</span>
              </button>
            </form>

            {/* First Time Student Onboarding Link */}
            <div className="mt-3.5 pt-3 border-t border-white/10 text-center">
              <button
                type="button"
                onClick={onNavigateOnboarding}
                className="text-xs font-semibold text-amber-400/90 hover:text-amber-300 transition-colors cursor-pointer"
              >
                First-time student? Complete your profile setup →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
