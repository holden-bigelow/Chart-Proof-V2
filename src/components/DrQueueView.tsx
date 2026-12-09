import React, { useEffect, useState } from 'react';
import {
  ClipboardList,
  Lock,
  Copy,
  Check,
  Trash2,
  CheckCircle2,
  Clock,
  Search,
  Bell,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { ClinicSettings, DrQueueItem } from '../types/clinical';
import {
  evaluateGuardrails,
  formatAssistantSignature,
} from '../utils/noteGenerator';
import { isDoctorCreatedQueueItem } from '../services/reminderService';
import { DoctorReviewWorkspace } from './DoctorReviewWorkspace';

interface DrQueueViewProps {
  queue: DrQueueItem[];
  settings: ClinicSettings;
  isDoctorAdmin: boolean;
  onRequestDoctorUnlock: () => void;
  onOpenReminders?: () => void;
  onUpdateQueueItem: (id: string, patch: Partial<DrQueueItem>) => void;
  onRemoveQueueItem: (id: string) => void;
  onClearFinalized: () => void;
  onEditInBuilder: (item: DrQueueItem) => void;
}

function formatQueueAge(createdAt: number): string {
  const mins = Math.max(0, Math.floor((Date.now() - createdAt) / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

export const DrQueueView: React.FC<DrQueueViewProps> = ({
  queue,
  settings,
  isDoctorAdmin,
  onRequestDoctorUnlock,
  onOpenReminders,
  onUpdateQueueItem,
  onRemoveQueueItem,
  onClearFinalized,
  onEditInBuilder,
}) => {
  const [statusFilter, setStatusFilter] = useState<'pending_review' | 'finalized' | 'all'>('pending_review');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClearFinalized, setConfirmClearFinalized] = useState(false);

  const pendingCount = queue.filter((q) => q.status === 'pending_review').length;
  const finalizedCount = queue.filter((q) => q.status === 'finalized').length;

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredQueue = queue
    .filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        item.label,
        item.provider,
        item.assistantName,
        item.operatoryId,
        ...item.cdtCodes,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    })
    .sort((a, b) => {
      if (statusFilter === 'all' && a.status !== b.status) {
        return a.status === 'pending_review' ? -1 : 1;
      }
      return 0;
    });

  const [selectedId, setSelectedId] = useState<string | null>(
    () => filteredQueue[0]?.id ?? null
  );
  const [mobileScreen, setMobileScreen] = useState<'list' | 'detail'>('list');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Keep selectedId valid when queue or filters change
  useEffect(() => {
    if (filteredQueue.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filteredQueue.some((q) => q.id === selectedId)) {
      setSelectedId(filteredQueue[0].id);
    }
  }, [queue, statusFilter, searchQuery, selectedId]);

  const selectedItem =
    filteredQueue.find((q) => q.id === selectedId) ?? filteredQueue[0] ?? null;

  const handleCopyText = async (
    e: React.MouseEvent,
    key: string,
    text: string
  ) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-4">
      {/* Warm Clinical Studio Header & Filter Strip */}
      <div className="studio-card rounded-2xl px-3.5 sm:px-5 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
          <div className="flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-[#1E4D42] shrink-0" />
            <h1 className="font-display text-base sm:text-lg font-medium text-[#1C2421] whitespace-nowrap">
              Doctor Review Queue ({queue.length})
            </h1>
          </div>

          {queue.length > 0 && (
            <>
              <div className="hidden sm:block w-px h-4 bg-[#E5DFD3]" aria-hidden="true" />
              <div className="flex items-center gap-1 p-0.5 bg-[#EFECE4] rounded-full border border-[#E5DFD3] overflow-x-auto max-w-full">
                <button
                  type="button"
                  onClick={() => setStatusFilter('pending_review')}
                  className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    statusFilter === 'pending_review'
                      ? 'bg-white text-[#1C2421] shadow-xs'
                      : 'text-[#5A635E] hover:text-[#1C2421]'
                  }`}
                >
                  Pending ({pendingCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('finalized')}
                  className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    statusFilter === 'finalized'
                      ? 'bg-white text-[#1C2421] shadow-xs'
                      : 'text-[#5A635E] hover:text-[#1C2421]'
                  }`}
                >
                  Finalized ({finalizedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    statusFilter === 'all'
                      ? 'bg-white text-[#1C2421] shadow-xs'
                      : 'text-[#5A635E] hover:text-[#1C2421]'
                  }`}
                >
                  All ({queue.length})
                </button>
              </div>

              <div className="relative w-full sm:w-48">
                <Search className="w-3.5 h-3.5 text-[#8B928D] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter tooth, procedure, staff..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-[#F8F6F1] border border-[#E5DFD3] rounded-full text-[#1C2421] placeholder:text-[#8B928D] focus:outline-none focus:border-[#1E4D42] w-full"
                />
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isDoctorAdmin && pendingCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const pendingItems = queue.filter((q) => q.status === 'pending_review');
                const currentIdx = pendingItems.findIndex((q) => q.id === selectedId);
                const nextItem =
                  pendingItems[(currentIdx + 1) % pendingItems.length] ?? pendingItems[0];
                if (nextItem) {
                  setStatusFilter('pending_review');
                  setSelectedId(nextItem.id);
                  setMobileScreen('detail');
                }
              }}
              className="px-3 py-1.5 text-xs font-semibold bg-[#1E4D42] hover:bg-[#173D34] text-[#FAF8F3] rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Next Pending ({pendingCount})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}

          {isDoctorAdmin && onOpenReminders && (
            <button
              type="button"
              onClick={onOpenReminders}
              className="px-3 py-1.5 text-xs font-semibold border border-[#D4CCBC] bg-white hover:bg-[#EFECE4] text-[#1C2421] rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Bell className="w-3.5 h-3.5 text-[#1E4D42]" />
              <span>Note Reminders</span>
            </button>
          )}

          {!isDoctorAdmin && (
            <button
              type="button"
              onClick={onRequestDoctorUnlock}
              className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Unlock Doctor PIN to Audit &amp; Edit</span>
            </button>
          )}

          {isDoctorAdmin && finalizedCount > 0 && (
            confirmClearFinalized ? (
              <div className="flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1 text-xs">
                <span className="font-semibold text-red-900 whitespace-nowrap">
                  Clear {finalizedCount} finalized?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearFinalized();
                    setConfirmClearFinalized(false);
                  }}
                  className="px-2.5 py-0.5 font-bold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearFinalized(false)}
                  className="px-2 py-0.5 font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearFinalized(true)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
              >
                Clear Finalized ({finalizedCount})
              </button>
            )
          )}
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-12 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-700">
            Dr Review is currently empty.
          </p>
          <p className="text-xs text-slate-500">
            Click &ldquo;Send to Dr Review&rdquo; from Chart Builder or Free-Text Draft to queue a chart for doctor review.
          </p>
        </div>
      ) : filteredQueue.length === 0 ? (
        statusFilter === 'pending_review' && !normalizedQuery && finalizedCount > 0 ? (
          <div className="bg-white border border-dashed border-emerald-300 rounded-2xl p-10 text-center space-y-3">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 mx-auto">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800">
                All caught up — 0 pending charts.
              </p>
              <p className="text-xs text-slate-500">
                {finalizedCount} finalized chart{finalizedCount === 1 ? '' : 's'} in archive.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setStatusFilter('finalized')}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#1E4D42] hover:bg-[#173D34] text-white rounded-lg cursor-pointer"
              >
                View Finalized ({finalizedCount})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className="px-3.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer"
              >
                View All ({queue.length})
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-8 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">
              No queued charts match the current filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setStatusFilter(pendingCount > 0 ? 'pending_review' : 'all');
                setSearchQuery('');
              }}
              className="px-3.5 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg cursor-pointer"
            >
              Reset Filter
            </button>
          </div>
        )
      ) : (
        /* Split-Pane Master-Detail Layout: Left Patient Rail + Right Review Workspace */
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left Queue List Rail (Master on mobile, left rail on xl+) */}
          <aside
            className={`${
              mobileScreen === 'list' ? 'block' : 'hidden xl:block'
            } xl:col-span-3 xl:sticky xl:top-20 space-y-2 xl:max-h-[calc(100vh-7rem)] xl:overflow-y-auto xl:pr-1`}
          >
            {filteredQueue.map((item) => {
              const isSelected = selectedItem?.id === item.id;
              const matchedAst = settings.assistants.find(
                (a) => a.id === item.assistantId
              );
              const assistantSig = formatAssistantSignature(
                matchedAst?.name ?? item.assistantName,
                matchedAst?.number ?? item.assistantNumber
              );
              const cachedScore = item.aiAudit?.score;
              const isFreeTextItem =
                item.operatoryId === 'Guided Auto-Note' ||
                item.operatoryId === 'Free-Text Draft';
              const missingCount = isFreeTextItem
                ? 0
                : evaluateGuardrails(item.sessionSnapshot).issues.filter(
                    (i) => i.severity === 'blocking'
                  ).length;

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setSelectedId(item.id);
                    setMobileScreen('detail');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedId(item.id);
                      setMobileScreen('detail');
                    }
                  }}
                  className={`p-3 rounded-xl border text-left transition-all cursor-pointer space-y-2 ${
                    isSelected
                      ? 'bg-teal-50/50 border-teal-600 ring-2 ring-teal-500/20'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 leading-snug">
                        {item.label}
                      </span>
                      <span
                        className={`text-[11px] font-semibold shrink-0 flex items-center gap-1 whitespace-nowrap ${
                          item.status === 'finalized'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {item.status === 'finalized' ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Final</span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3" />
                            <span>Pending</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 tabular-nums leading-snug">
                      {item.provider} · {assistantSig}
                      <> · {formatQueueAge(item.createdAt)}</>
                      {isDoctorCreatedQueueItem(item) && (
                        <span className="ml-1.5 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                          Self-note
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums min-w-0">
                      {item.cdtCodes.length > 0 && (
                        <span className="font-mono font-semibold text-teal-800 truncate">
                          {item.cdtCodes.join(', ')}
                        </span>
                      )}
                      {missingCount > 0 && (
                        <span className="font-semibold text-amber-700">
                          {missingCount} open
                        </span>
                      )}
                      {typeof cachedScore === 'number' && (
                        <span
                          className={`font-bold ${
                            cachedScore >= 80
                              ? 'text-emerald-700'
                              : cachedScore >= 50
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {cachedScore}/100
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => handleCopyText(e, `note-${item.id}`, item.fullNote)}
                        title="Copy clinical note"
                        className="px-2 py-0.5 text-[11px] font-semibold bg-white border border-slate-200 hover:bg-teal-50 hover:border-teal-300 text-slate-700 rounded flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === `note-${item.id}` ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      {isDoctorAdmin &&
                        (confirmDeleteId === item.id ? (
                          <div
                            className="flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveQueueItem(item.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-1.5 py-0.5 text-[11px] font-bold bg-red-600 hover:bg-red-700 text-white rounded cursor-pointer"
                            >
                              Del
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1 py-0.5 text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(item.id);
                            }}
                            title="Remove from Dr Review"
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </aside>

          {/* Right Review Canvas: Warm Clinical Studio Doctor Review Workspace */}
          <div
            className={`${
              mobileScreen === 'detail' ? 'block' : 'hidden xl:block'
            } xl:col-span-9 min-w-0`}
          >
            {/* Mobile Detail Back + Prev/Next Stepper (< xl) */}
            {selectedItem && (
              <div className="xl:hidden sticky top-14 md:top-16 z-20 mb-3 bg-[#FAF8F3]/95 backdrop-blur border border-[#E5DFD3] rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-xs">
                <button
                  type="button"
                  onClick={() => setMobileScreen('list')}
                  className="px-2.5 py-1 text-xs font-semibold bg-white border border-[#D4CCBC] rounded-lg text-[#1C2421] flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Queue ({filteredQueue.length})</span>
                </button>

                {(() => {
                  const idx = filteredQueue.findIndex((q) => q.id === selectedItem.id);
                  const hasPrev = idx > 0;
                  const hasNext = idx >= 0 && idx < filteredQueue.length - 1;
                  return (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] font-semibold text-[#5A635E] tabular-nums mr-1">
                        {idx + 1} / {filteredQueue.length}
                      </span>
                      <button
                        type="button"
                        disabled={!hasPrev}
                        onClick={() => {
                          if (hasPrev) setSelectedId(filteredQueue[idx - 1].id);
                        }}
                        aria-label="Previous chart"
                        className="w-7 h-7 rounded-lg border border-[#D4CCBC] bg-white text-[#1C2421] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={!hasNext}
                        onClick={() => {
                          if (hasNext) setSelectedId(filteredQueue[idx + 1].id);
                        }}
                        aria-label="Next chart"
                        className="w-7 h-7 rounded-lg border border-[#D4CCBC] bg-white text-[#1C2421] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}

            {selectedItem && (
              <DoctorReviewWorkspace
                key={selectedItem.id}
                queueItem={selectedItem}
                settings={settings}
                isDoctorAdmin={isDoctorAdmin}
                onRequestDoctorUnlock={onRequestDoctorUnlock}
                onUpdateQueueNote={(newNote) =>
                  onUpdateQueueItem(selectedItem.id, { fullNote: newNote })
                }
                onUpdateAuditScore={(score, critique) =>
                  onUpdateQueueItem(selectedItem.id, {
                    aiAudit: {
                      score,
                      critique,
                      auditFlags: [],
                      annotations: [],
                      hasRunProfessorAi: true,
                      updatedAt: Date.now(),
                    },
                  })
                }
                onToggleQueueFinalized={() =>
                  onUpdateQueueItem(selectedItem.id, {
                    status:
                      selectedItem.status === 'finalized'
                        ? 'pending_review'
                        : 'finalized',
                  })
                }
                onEditInBuilder={() => onEditInBuilder(selectedItem)}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
