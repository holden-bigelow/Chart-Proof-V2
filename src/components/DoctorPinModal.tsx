import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';

interface DoctorPinModalProps {
  expectedPin: string;
  onSuccess: () => void;
  onClose: () => void;
}

export const DoctorPinModal: React.FC<DoctorPinModalProps> = ({
  expectedPin,
  onSuccess,
  onClose,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.trim() === expectedPin) {
      onSuccess();
    } else {
      setError('Incorrect 4-digit Doctor PIN.');
      setPin('');
    }
  };

  const handleClose = () => {
    setPin('');
    setError('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-teal-700" />
            <h2 className="text-base font-bold text-slate-900">
              Doctor Admin Mode
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-600">
          Enter your 4-digit Doctor PIN to unlock Clinic Settings &amp; Supplies, Rx Favorites, security codes, and Dr Review editing.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              autoFocus
              value={pin}
              onChange={(e) => {
                setPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                if (error) setError('');
              }}
              placeholder="4-digit PIN"
              className="w-full px-4 py-2.5 text-center text-lg font-mono tracking-[0.5em] bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            {error && (
              <p className="mt-2 text-xs font-medium text-red-600" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer"
            >
              Unlock Doctor Admin
            </button>
          </div>
        </form>

        {expectedPin === '1234' && (
          <p className="text-[11px] text-slate-400 text-center">
            Default PIN: <span className="font-mono text-slate-600">1234</span>
          </p>
        )}
      </div>
    </div>
  );
};
