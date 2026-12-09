import React, { useState } from 'react';
import {
  Bell,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Send,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import {
  downloadDailyReminderIcs,
  getNotificationPermission,
  requestNotificationPermission,
  sendDeviceNotification,
  sendNtfyNotification,
  type ReminderSettings,
} from '../services/reminderService';

interface NoteRemindersModalProps {
  settings: ReminderSettings;
  pendingAssistantCount: number;
  ignoredDoctorCount: number;
  onChangeSettings: (next: ReminderSettings) => void;
  onClose: () => void;
}

export const NoteRemindersModal: React.FC<NoteRemindersModalProps> = ({
  settings,
  pendingAssistantCount,
  ignoredDoctorCount,
  onChangeSettings,
  onClose,
}) => {
  const [draft, setDraft] = useState<ReminderSettings>(settings);
  const [permState, setPermState] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const commit = (next: ReminderSettings) => {
    setDraft(next);
    onChangeSettings(next);
  };

  const handleEnableBrowserAlerts = async () => {
    setErrorMsg(null);
    const res = await requestNotificationPermission();
    setPermState(res);
    if (res === 'granted') {
      commit({ ...draft, browserPushEnabled: true });
      setStatusMsg('Device notifications enabled for ChartProof.');
    } else if (res === 'denied') {
      setErrorMsg(
        'Notifications are blocked in browser/iOS settings. On iPhone, install to Home Screen first via Safari Share -> Add to Home Screen.'
      );
    }
  };

  const handleTestAlert = async () => {
    setTesting(true);
    setErrorMsg(null);
    setStatusMsg(null);

    const count = pendingAssistantCount;
    const title =
      count > 0
        ? `ChartProof: ${count} assistant note${count === 1 ? '' : 's'} waiting`
        : 'ChartProof Reminder Test';
    const body =
      count > 0
        ? `You have ${count} pending assistant chart${count === 1 ? '' : 's'} in Dr Review.`
        : 'Low-noise reminders are active — you will only be nudged when assistant notes are waiting.';

    let delivered = false;
    if (draft.browserPushEnabled && permState === 'granted') {
      delivered = await sendDeviceNotification(title, body);
    }
    if (draft.ntfyTopic.trim()) {
      const ntfyRes = await sendNtfyNotification(draft.ntfyTopic, title, body);
      if (!ntfyRes.ok) {
        setErrorMsg(ntfyRes.error || 'Could not send ntfy push.');
      } else {
        delivered = true;
      }
    }

    setTesting(false);
    if (delivered) {
      setStatusMsg('Test alert sent!');
    } else if (!draft.ntfyTopic.trim() && permState !== 'granted') {
      setErrorMsg('Enable Device Notifications or enter an ntfy topic first.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="w-full max-w-lg rounded-2xl bg-[#FAF8F3] border border-[#E5DFD3] shadow-2xl overflow-hidden my-auto">
        <div className="px-6 py-4 bg-white border-b border-[#E5DFD3] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#1E4D42] text-[#FAF8F3] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1C2421]">
                Smart Note Reminders
              </h2>
              <p className="text-xs text-[#5A635E]">
                Low-noise nudges so assistant notes never pile up
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#5A635E] hover:text-[#1C2421] rounded-lg hover:bg-[#EFECE4] cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {/* Live Queue Filter Summary */}
          <div className="p-3.5 rounded-xl bg-[#ECF3F0] border border-[#C7DDD4] flex items-center justify-between gap-3">
            <div className="text-xs text-[#173D34]">
              <span className="font-semibold">
                {pendingAssistantCount} assistant note{pendingAssistantCount === 1 ? '' : 's'} waiting
              </span>
              {ignoredDoctorCount > 0 && (
                <span className="text-[#3C6A5E]">
                  {' '}
                  · {ignoredDoctorCount} doctor-created skipped
                </span>
              )}
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E4D42]">
              <ShieldCheck className="w-3.5 h-3.5" />
              Zero PHI
            </span>
          </div>

          {/* Master & Doctor-Own Filter */}
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs font-semibold text-[#1C2421]">
                  Enable Smart Reminders &amp; App Badge
                </div>
                <div className="text-[11px] text-[#5A635E]">
                  Shows unread count on Home Screen icon &amp; browser tab. Silent when queue is 0.
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => commit({ ...draft, enabled: e.target.checked })}
                className="mt-0.5 h-4 w-4 accent-[#1E4D42] cursor-pointer"
              />
            </label>

            <div className="border-t border-[#EFECE4] pt-3">
              <label className="flex items-start justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#1C2421]">
                    Ignore notes I create in Doctor Mode
                  </div>
                  <div className="text-[11px] text-[#5A635E]">
                    Never alert or count notes you started while unlocked as Doctor.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.ignoreDoctorCreated}
                  onChange={(e) =>
                    commit({ ...draft, ignoreDoctorCreated: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-[#1E4D42] cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* 1-2 Daily Digest Nudges */}
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div className="flex items-start gap-2">
                <Clock className="w-4 h-4 text-[#1E4D42] mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-[#1C2421]">
                    1–2 Daily Digest Nudges (Not 20 texts)
                  </div>
                  <div className="text-[11px] text-[#5A635E]">
                    Sends a single summary only if assistant notes are still unreviewed.
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.digestEnabled}
                onChange={(e) =>
                  commit({ ...draft, digestEnabled: e.target.checked })
                }
                className="mt-0.5 h-4 w-4 accent-[#1E4D42] cursor-pointer"
              />
            </label>

            {draft.digestEnabled && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-[#5A635E] mb-1">
                    Midday Check-In
                  </label>
                  <input
                    type="time"
                    value={draft.digestTime1}
                    onChange={(e) =>
                      commit({ ...draft, digestTime1: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#FAF8F3] border border-[#D4CCBC] rounded-lg text-[#1C2421]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#5A635E] mb-1">
                    End-of-Day Wrap-Up
                  </label>
                  <input
                    type="time"
                    value={draft.digestTime2}
                    onChange={(e) =>
                      commit({ ...draft, digestTime2: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 text-xs bg-[#FAF8F3] border border-[#D4CCBC] rounded-lg text-[#1C2421]"
                  />
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[#EFECE4] flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#1C2421]">
                  Escalation-Only Stale Reminder
                </div>
                <div className="text-[11px] text-[#5A635E]">
                  Nudge once if an assistant note sits untouched past:
                </div>
              </div>
              <select
                value={draft.escalationEnabled ? String(draft.escalationHours) : 'off'}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'off') {
                    commit({ ...draft, escalationEnabled: false });
                  } else {
                    commit({
                      ...draft,
                      escalationEnabled: true,
                      escalationHours: Number(val),
                    });
                  }
                }}
                className="px-2.5 py-1.5 text-xs font-semibold bg-[#FAF8F3] border border-[#D4CCBC] rounded-lg text-[#1C2421]"
              >
                <option value="off">Off</option>
                <option value="2">2 hours</option>
                <option value="3">3 hours</option>
                <option value="4">4 hours</option>
                <option value="6">6 hours</option>
              </select>
            </div>
          </div>

          {/* iPhone Delivery Channels */}
          <div className="bg-white border border-[#E5DFD3] rounded-xl p-4 space-y-3.5">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[#1E4D42]" />
              <div className="text-xs font-semibold text-[#1C2421]">
                iPhone &amp; Device Delivery
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[#FAF8F3] border border-[#E5DFD3]">
              <div className="text-[11px] text-[#1C2421]">
                <strong>Browser / Home Screen Alerts:</strong>{' '}
                {permState === 'granted' ? (
                  <span className="text-emerald-700 font-semibold">Allowed</span>
                ) : permState === 'denied' ? (
                  <span className="text-red-600 font-semibold">Blocked</span>
                ) : permState === 'unsupported' ? (
                  <span className="text-[#5A635E]">Install to iPhone Home Screen</span>
                ) : (
                  <span className="text-amber-700 font-semibold">Not enabled yet</span>
                )}
              </div>
              {permState !== 'granted' && permState !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void handleEnableBrowserAlerts()}
                  className="px-3 py-1 text-xs font-semibold bg-[#1E4D42] hover:bg-[#173D34] text-[#FAF8F3] rounded-lg cursor-pointer"
                >
                  Allow Alerts
                </button>
              )}
            </div>

            {/* 1-tap Apple Calendar / Reminders recurring nudge */}
            <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#FAF8F3] border border-[#E5DFD3]">
              <div className="text-[11px] text-[#5A635E]">
                <strong className="text-[#1C2421] block">
                  iPhone Calendar / Reminders Nudge
                </strong>
                Adds a weekday reminder at your digest times with a 1-tap link to Dr Review (works even when the app is closed).
              </div>
              <button
                type="button"
                onClick={() => {
                  downloadDailyReminderIcs(
                    draft.digestTime1,
                    draft.digestTime2,
                    window.location.origin
                  );
                  setStatusMsg('Downloaded calendar reminder (.ics) — open it on your iPhone to add.');
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-white hover:bg-[#EFECE4] border border-[#D4CCBC] text-[#1C2421] rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5 text-[#1E4D42]" />
                <span>Add to iPhone</span>
              </button>
            </div>

            {/* Optional ntfy.sh instant lock-screen push */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-semibold text-[#1C2421]">
                Optional Instant iPhone Push Topic (free ntfy app, zero PHI)
              </label>
              <input
                type="text"
                value={draft.ntfyTopic}
                onChange={(e) => commit({ ...draft, ntfyTopic: e.target.value })}
                placeholder="e.g. chartproof-holden-notes-9482"
                className="w-full px-3 py-2 text-xs font-mono bg-[#FAF8F3] border border-[#D4CCBC] rounded-lg text-[#1C2421] placeholder:text-[#8B928D]"
              />
              <p className="text-[11px] text-[#5A635E]">
                Install the free <strong>ntfy</strong> app on iPhone and subscribe to a private topic name above to get digest/escalation pushes without SMS fees.
              </p>
            </div>
          </div>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-white border-t border-[#E5DFD3] flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTestAlert()}
            className="px-3.5 py-2 text-xs font-semibold border border-[#D4CCBC] bg-[#FAF8F3] hover:bg-[#EFECE4] text-[#1C2421] rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5 text-[#1E4D42]" />
            <span>{testing ? 'Sending...' : 'Send Test Alert'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-xs font-semibold bg-[#1E4D42] hover:bg-[#173D34] text-[#FAF8F3] rounded-xl cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
