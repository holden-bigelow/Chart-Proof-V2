import React, { useState } from 'react';
import { ArrowRight, KeyRound, Cloud, CloudOff, Bell } from 'lucide-react';
import type { AssistantProfile } from '../types/clinical';
import studioInteriorImg from '../assets/images/clinic_studio_interior_1796840508522.jpg';
import { PWAInstallButton } from './PWAInstallButton';

interface ClinicAccessGateProps {
  expectedDoctorPin: string;
  assistants: AssistantProfile[];
  pendingAssistantCount?: number;
  onUnlockAssistant: (assistantId: string) => void;
  onUnlockDoctor: () => void;
  cloudUserEmail?: string | null;
  cloudSyncing?: boolean;
  cloudError?: string | null;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
}

export const ClinicAccessGate: React.FC<ClinicAccessGateProps> = ({
  expectedDoctorPin,
  assistants,
  pendingAssistantCount = 0,
  onUnlockAssistant,
  onUnlockDoctor,
  cloudUserEmail,
  cloudSyncing,
  cloudError,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [heroImageFailed, setHeroImageFailed] = useState(false);

  const attemptLogin = (candidate: string) => {
    const trimmed = candidate.trim();
    if (trimmed.length < 4) {
      setError('Enter your 4-digit staff login code or Doctor PIN.');
      return;
    }

    if (trimmed === expectedDoctorPin) {
      setError('');
      onUnlockDoctor();
      return;
    }

    const matchedAssistant = assistants.find((ast) => ast.pin === trimmed);
    if (matchedAssistant) {
      setError('');
      onUnlockAssistant(matchedAssistant.id);
      return;
    }

    setError('Unrecognized 4-digit code. Check with your doctor or admin.');
  };

  const handleCodeChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    setCode(digits);
    if (error) setError('');

    if (digits.length === 4) {
      if (digits === expectedDoctorPin) {
        onUnlockDoctor();
        return;
      }
      const matched = assistants.find((ast) => ast.pin === digits);
      if (matched) {
        onUnlockAssistant(matched.id);
        return;
      }
      setError('Unrecognized 4-digit code. Try again.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    attemptLogin(code);
  };

  const usingDefaultCodes =
    expectedDoctorPin === '1234' &&
    assistants.some((a) => ['1001', '1002', '1003', '1004'].includes(a.pin));

  return (
    <div className="min-h-screen bg-[#F9F8F5] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Studio Panel (Desktop Split) */}
      <div className="relative hidden lg:flex lg:col-span-6 overflow-hidden bg-[#164238]">
        {!heroImageFailed ? (
          <img
            src={studioInteriorImg}
            alt="Minimalist architectural dental clinic studio interior in travertine and dark pine"
            referrerPolicy="no-referrer"
            onError={() => setHeroImageFailed(true)}
            className="w-full h-full object-cover object-center"
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-full h-full bg-gradient-to-br from-[#164238] via-[#1C4D41] to-[#0E2822]"
          />
        )}

        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#141E1A]/88 via-[#141E1A]/25 to-[#141E1A]/10"
        />

        <div className="relative z-10 mt-auto p-12 xl:p-14 w-full space-y-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D7E6E0]">
            Chairside Documentation
          </p>
          <h2 className="font-editorial text-3xl xl:text-[34px] font-normal leading-[1.2] text-[#F9F8F5] max-w-md">
            Quietly structured clinical records, ready for doctor review.
          </h2>
          <div className="pt-2 border-t border-white/15 flex items-center gap-4 text-xs text-[#E4EDE9]/85 tracking-wide">
            <span>Zero-PHI Architecture</span>
            <span aria-hidden="true">·</span>
            <span>Multi-Operatory Cloud Sync</span>
          </div>
        </div>
      </div>

      {/* Right Sign-In Column */}
      <div className="lg:col-span-6 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between gap-3 max-w-[400px] w-full mx-auto">
          <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#57635D]">
            Operatory Access
          </span>
          <PWAInstallButton compact />
        </div>

        <main className="max-w-[400px] w-full mx-auto my-auto py-8 space-y-7">
          {/* Typographic Wordmark */}
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-[#141E1A]">
              ChartProof
            </h1>
            <p className="text-sm text-[#57635D]">
              Clinical Documentation Studio — enter your 4-digit staff code or Doctor PIN.
            </p>
          </div>

          {pendingAssistantCount > 0 && (
            <div className="px-3.5 py-2.5 rounded-lg bg-[#FDF6EC] border border-[#E6C89B] text-xs text-[#7D470B] flex items-center gap-2.5">
              <Bell className="w-4 h-4 text-[#9A5B13] shrink-0" />
              <span className="leading-snug">
                <strong className="font-semibold tabular-nums">
                  {pendingAssistantCount}
                </strong>{' '}
                assistant note{pendingAssistantCount === 1 ? '' : 's'} waiting in Dr Review.
              </span>
            </div>
          )}

          {/* 4-Digit PIN Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="quick-code-input"
                className="block text-xs font-semibold text-[#141E1A]"
              >
                Staff Login Code or Doctor PIN
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[#57635D] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="quick-code-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  value={code}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  placeholder="4-digit code"
                  className="w-full h-12 pl-10 pr-4 text-center text-lg font-mono tracking-[0.55em] bg-white border border-[#D4CEC0] rounded-lg text-[#141E1A] placeholder:text-[#57635D]/70 placeholder:text-sm placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-[#164238]/20 focus:border-[#164238] tabular-nums transition-colors"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-[#9E2A2B]" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="w-full h-11 flex items-center justify-center gap-2 px-4 bg-[#164238] hover:bg-[#10322A] text-[#F9F8F5] text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <span>Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Hairline-Separated Multi-Computer Cloud Sync Control */}
          <div className="pt-5 border-t border-[#E6E2D8] space-y-2.5">
            {cloudUserEmail ? (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Cloud className="w-4 h-4 text-[#1A654A] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#1A654A]">
                      {cloudSyncing ? 'Syncing Clinic Cloud…' : 'Clinic Cloud Synced'}
                    </div>
                    <div className="text-[11px] text-[#57635D] truncate">
                      {cloudUserEmail}
                    </div>
                  </div>
                </div>
                {onSignOutGoogle && (
                  <button
                    type="button"
                    onClick={onSignOutGoogle}
                    className="text-xs font-semibold text-[#57635D] hover:text-[#141E1A] px-2.5 py-1.5 rounded-lg border border-[#D4CEC0] bg-white hover:bg-[#F4F2EC] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Sign Out
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <CloudOff className="w-4 h-4 text-[#57635D] shrink-0" />
                  <span className="text-xs font-medium text-[#57635D] truncate">
                    Multi-Computer Cloud Sync
                  </span>
                </div>
                {onSignInGoogle && (
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    disabled={cloudSyncing}
                    className="px-3 py-1.5 bg-white hover:bg-[#F4F2EC] border border-[#D4CEC0] text-[#141E1A] text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {cloudSyncing ? 'Connecting…' : 'Sign in with Google'}
                  </button>
                )}
              </div>
            )}
            {cloudError && (
              <p className="text-[11px] font-medium text-[#9E2A2B]" role="alert">
                {cloudError}
              </p>
            )}
          </div>
        </main>

        {/* Quiet Zero-PHI & Setup Footer */}
        <footer className="max-w-[400px] w-full mx-auto pt-4 border-t border-[#E6E2D8] space-y-1.5 text-[11px] text-[#57635D]">
          <p>
            Zero-PHI policy: never enter patient names, DOB, phone numbers, or chart IDs.
          </p>
          {usingDefaultCodes && !cloudUserEmail && (
            <p className="tabular-nums">
              Setup codes — Assistants:{' '}
              <span className="font-mono text-[#141E1A]">1001–1004</span> · Doctor:{' '}
              <span className="font-mono text-[#141E1A]">1234</span>
            </p>
          )}
        </footer>
      </div>
    </div>
  );
};
