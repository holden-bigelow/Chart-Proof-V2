import React, { useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install ChartProof as an app"
        className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#C2D9D0] bg-[#EAF3F0] text-[#164238] hover:bg-[#DDECE6] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{compact ? <span className="hidden md:inline">App</span> : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          title="Add ChartProof to your iPhone Home Screen"
          className="px-2 md:px-2.5 h-8 md:h-auto md:py-1.5 text-xs font-semibold rounded-lg border border-[#D4CEC0] bg-white text-[#141E1A] hover:bg-[#F4F2EC] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-[#164238]" />
          <span className={compact ? 'hidden md:inline' : ''}>
            {compact ? 'iPhone' : 'iPhone App'}
          </span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141E1A]/45 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-[#F9F8F5] border border-[#E6E2D8] p-6 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#164238] text-[#F9F8F5] flex items-center justify-center shrink-0">
                    <Smartphone className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#141E1A]">
                      Add to iPhone Home Screen
                    </h3>
                    <p className="text-xs text-[#57635D]">
                      Runs full-screen with red queue badge &amp; alerts
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="p-1 text-[#57635D] hover:text-[#141E1A] cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="space-y-2.5 text-xs text-[#141E1A] bg-white border border-[#E6E2D8] rounded-xl p-3.5">
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#164238]">1.</span>
                  <span>
                    Open your published ChartProof link in <strong>Safari</strong> on iPhone.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#164238]">2.</span>
                  <span className="flex items-center gap-1 flex-wrap">
                    Tap the <Share className="w-3.5 h-3.5 inline text-[#164238]" />{' '}
                    <strong>Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono font-bold text-[#164238]">3.</span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>, then tap{' '}
                    <strong>Add</strong>.
                  </span>
                </li>
              </ol>

              <p className="text-[11px] text-[#57635D] leading-relaxed">
                Once launched from your Home Screen icon, you can turn on push notifications inside{' '}
                <strong>Note Reminders</strong>.
              </p>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 px-4 bg-[#164238] hover:bg-[#10322A] text-[#F9F8F5] text-xs font-semibold rounded-xl cursor-pointer transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
