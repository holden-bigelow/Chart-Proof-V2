import type { DrQueueItem } from '../types/clinical';

export interface ReminderSettings {
  enabled: boolean;
  ignoreDoctorCreated: boolean;
  digestEnabled: boolean;
  digestTime1: string; // HH:MM (24h), e.g. '12:30'
  digestTime2: string; // HH:MM (24h), e.g. '17:00' or ''
  escalationEnabled: boolean;
  escalationHours: number; // e.g. 2, 3, 4, 6
  browserPushEnabled: boolean;
  ntfyTopic: string; // optional ntfy.sh topic for background iPhone push
}

export const DEFAULT_REMINDER_SETTINGS: ReminderSettings = {
  enabled: true,
  ignoreDoctorCreated: true,
  digestEnabled: true,
  digestTime1: '12:30',
  digestTime2: '17:00',
  escalationEnabled: true,
  escalationHours: 3,
  browserPushEnabled: true,
  ntfyTopic: '',
};

const STORAGE_KEYS = {
  SETTINGS: 'chartproof_reminder_settings_v1',
  FIRED_DIGESTS: 'chartproof_fired_digests_v1',
  ESCALATED_IDS: 'chartproof_escalated_note_ids_v1',
} as const;

export function loadReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return DEFAULT_REMINDER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ReminderSettings>;
    return {
      ...DEFAULT_REMINDER_SETTINGS,
      ...parsed,
      escalationHours:
        typeof parsed.escalationHours === 'number' && parsed.escalationHours >= 1
          ? parsed.escalationHours
          : DEFAULT_REMINDER_SETTINGS.escalationHours,
      ntfyTopic: typeof parsed.ntfyTopic === 'string' ? parsed.ntfyTopic : '',
    };
  } catch {
    return DEFAULT_REMINDER_SETTINGS;
  }
}

export function saveReminderSettings(next: ReminderSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function isDoctorCreatedQueueItem(item: DrQueueItem): boolean {
  return item.sessionSnapshot?.createdByRole === 'doctor';
}

export function getActionablePendingNotes(
  queue: DrQueueItem[],
  ignoreDoctorCreated: boolean
): DrQueueItem[] {
  return queue.filter((item) => {
    if (item.status !== 'pending_review') return false;
    if (ignoreDoctorCreated && isDoctorCreatedQueueItem(item)) return false;
    return true;
  });
}

export function updateAppBadges(pendingCount: number): void {
  if (typeof document !== 'undefined') {
    const baseTitle = 'ChartProof — Chairside Clinical Studio';
    document.title = pendingCount > 0 ? `(${pendingCount}) ${baseTitle}` : baseTitle;
  }

  if (typeof navigator !== 'undefined') {
    const nav = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    if (pendingCount > 0 && typeof nav.setAppBadge === 'function') {
      void nav.setAppBadge(pendingCount).catch(() => {});
    } else if (pendingCount === 0 && typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {});
    }
  }
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function sendDeviceNotification(
  title: string,
  body: string
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }

  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: 'chartproof-dr-review',
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export async function sendNtfyNotification(
  topic: string,
  title: string,
  message: string
): Promise<{ ok: boolean; error?: string }> {
  const clean = topic.trim();
  if (!clean) return { ok: false, error: 'No ntfy topic configured.' };
  try {
    const resp = await fetch('/api/reminders/ntfy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic: clean, title, message }),
    });
    if (!resp.ok) {
      const data = (await resp.json().catch(() => ({}))) as { error?: string };
      return { ok: false, error: data.error || 'Failed to send push alert.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error sending push alert.' };
  }
}

function getLocalDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parseTimeToMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function loadStringSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveStringSet(key: string, set: Set<string>, maxEntries = 60): void {
  try {
    const arr = Array.from(set).slice(-maxEntries);
    localStorage.setItem(key, JSON.stringify(arr));
  } catch {
    // Ignore
  }
}

export interface ReminderTriggerResult {
  title: string;
  body: string;
  kind: 'digest' | 'escalation';
}

export async function evaluateRemindersTick(
  queue: DrQueueItem[],
  settings: ReminderSettings,
  isDoctorDevice: boolean
): Promise<ReminderTriggerResult | null> {
  if (!isDoctorDevice || !settings.enabled) return null;

  const actionable = getActionablePendingNotes(queue, settings.ignoreDoctorCreated);
  if (actionable.length === 0) return null;

  const now = new Date();
  const nowMs = now.getTime();
  const todayKey = getLocalDateKey(now);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // 1. Check 1–2 Daily Digest windows (fire once within a 45-min window after scheduled time)
  if (settings.digestEnabled) {
    const firedDigests = loadStringSet(STORAGE_KEYS.FIRED_DIGESTS);
    const times = [settings.digestTime1, settings.digestTime2].filter((t) =>
      Boolean(t && t.trim())
    );

    for (const timeStr of times) {
      const targetMinutes = parseTimeToMinutes(timeStr);
      if (targetMinutes === null) continue;
      const diff = currentMinutes - targetMinutes;
      if (diff >= 0 && diff <= 45) {
        const digestKey = `${todayKey}|${timeStr}`;
        if (!firedDigests.has(digestKey)) {
          firedDigests.add(digestKey);
          saveStringSet(STORAGE_KEYS.FIRED_DIGESTS, firedDigests);

          const count = actionable.length;
          const title = `ChartProof: ${count} note${count === 1 ? '' : 's'} waiting in Dr Review`;
          const body = `You have ${count} assistant-submitted note${
            count === 1 ? '' : 's'
          } to review (~${Math.max(1, Math.ceil(count * 0.5))} min to clear).`;

          if (settings.browserPushEnabled) {
            void sendDeviceNotification(title, body);
          }
          if (settings.ntfyTopic.trim()) {
            void sendNtfyNotification(settings.ntfyTopic, title, body);
          }
          return { title, body, kind: 'digest' };
        }
      }
    }
  }

  // 2. Check Escalation-only stale note reminder (fires once per note past threshold)
  if (settings.escalationEnabled && settings.escalationHours > 0) {
    const thresholdMs = settings.escalationHours * 60 * 60 * 1000;
    const escalatedIds = loadStringSet(STORAGE_KEYS.ESCALATED_IDS);
    const newlyStale = actionable.filter(
      (item) => nowMs - item.createdAt >= thresholdMs && !escalatedIds.has(item.id)
    );

    if (newlyStale.length > 0) {
      newlyStale.forEach((item) => escalatedIds.add(item.id));
      saveStringSet(STORAGE_KEYS.ESCALATED_IDS, escalatedIds);

      const totalCount = actionable.length;
      const title = `ChartProof: ${newlyStale.length} note${
        newlyStale.length === 1 ? '' : 's'
      } waiting ${settings.escalationHours}h+`;
      const body = `${totalCount} total pending note${
        totalCount === 1 ? '' : 's'
      } in Dr Review. Tap to wrap up.`;

      if (settings.browserPushEnabled) {
        void sendDeviceNotification(title, body);
      }
      if (settings.ntfyTopic.trim()) {
        void sendNtfyNotification(settings.ntfyTopic, title, body);
      }
      return { title, body, kind: 'escalation' };
    }
  }

  return null;
}

export function downloadDailyReminderIcs(
  digestTime1: string,
  digestTime2: string,
  appUrl: string
): void {
  const times = [digestTime1, digestTime2].filter((t) => parseTimeToMinutes(t) !== null);
  if (times.length === 0) return;

  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const dateStamp = `${y}${m}${d}`;

  const events = times
    .map((t, idx) => {
      const [hh, mm] = t.split(':');
      const start = `${dateStamp}T${hh}${mm}00`;
      const endMin = Number(mm) + 10;
      const endH = String(Number(hh) + Math.floor(endMin / 60)).padStart(2, '0');
      const endM = String(endMin % 60).padStart(2, '0');
      const end = `${dateStamp}T${endH}${endM}00`;
      return [
        'BEGIN:VEVENT',
        `UID:chartproof-note-check-${idx + 1}@chartproof.app`,
        `DTSTAMP:${dateStamp}T080000Z`,
        `DTSTART:${start}`,
        `DTEND:${end}`,
        'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
        'SUMMARY:Check ChartProof Dr Review Notes',
        `DESCRIPTION:Clear any pending assistant notes in ChartProof Dr Review: ${appUrl}`,
        `URL:${appUrl}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT0M',
        'ACTION:DISPLAY',
        'DESCRIPTION:Check ChartProof Dr Review Notes',
        'END:VALARM',
        'END:VEVENT',
      ].join('\r\n');
    })
    .join('\r\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ChartProof//Note Reminders//EN',
    'CALSCALE:GREGORIAN',
    events,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'chartproof-note-reminders.ics';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
