import React, { useState } from 'react';
import {
  Lock,
  Unlock,
  Package,
  ClipboardList,
  FileEdit,
  LogOut,
  Cloud,
  CloudOff,
  Bell,
} from 'lucide-react';
import type { ActiveTab, AssistantProfile } from '../types/clinical';
import { PWAInstallButton } from './PWAInstallButton';

interface TopNavBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  loggedInAssistant: AssistantProfile | null;
  drQueueCount: number;
  pendingAssistantCount?: number;
  isDoctorAdmin: boolean;
  onToggleDoctorAdmin: () => void;
  onOpenSupplyCloset: () => void;
  onOpenReminders?: () => void;
  onLockClinic: () => void;
  cloudUserEmail?: string | null;
  cloudSyncing?: boolean;
  onSignInGoogle?: () => void;
  onSignOutGoogle?: () => void;
}

export const TopNavBar: React.FC<TopNavBarProps> = ({
  activeTab,
  onSelectTab,
  loggedInAssistant,
  drQueueCount,
  pendingAssistantCount = 0,
  isDoctorAdmin,
  onToggleDoctorAdmin,
  onOpenSupplyCloset,
  onOpenReminders,
  onLockClinic,
  cloudUserEmail,
  cloudSyncing,
  onSignInGoogle,
  onSignOutGoogle,
}) => {
  const [showAccountMenu, setShowAccountMenu] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-[#F9F8F5]/95 backdrop-blur-md border-b border-[#E6E2D8]">
      {/* Compact iPhone / Mobile App Header (< md) */}
      <div className="flex md:hidden items-center justify-between gap-2 px-3.5 h-14">
        <div className="flex items-baseline gap-2 min-w-0">
          <span className="font-display text-base font-semibold tracking-tight text-[#141E1A] whitespace-nowrap">
            ChartProof
          </span>
          <span className="text-[11px] font-medium text-[#57635D] truncate">
            {isDoctorAdmin
              ? 'Doctor'
              : loggedInAssistant
                ? `${loggedInAssistant.name} ${loggedInAssistant.number}`.trim()
                : 'Assistant'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton compact />

          {isDoctorAdmin && onOpenReminders && (
            <button
              type="button"
              onClick={onOpenReminders}
              aria-label="Note Reminders & iPhone Alerts"
              title="Note Reminders & iPhone Alerts"
              className={`relative w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                pendingAssistantCount > 0
                  ? 'border-[#E6C89B] bg-[#FDF6EC] text-[#7D470B]'
                  : 'border-[#D4CEC0] bg-white text-[#141E1A]'
              }`}
            >
              <Bell className="w-4 h-4" />
              {pendingAssistantCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded bg-[#9A5B13] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                  {pendingAssistantCount}
                </span>
              )}
            </button>
          )}

          {/* Mobile Cloud Sync Button */}
          <div className="relative">
            {cloudUserEmail ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowAccountMenu((v) => !v)}
                  aria-label={`Cloud synced as ${cloudUserEmail}`}
                  title={`Cloud synced as ${cloudUserEmail}`}
                  className="w-8 h-8 rounded-lg border border-[#C2D9D0] bg-[#EAF3F0] text-[#164238] flex items-center justify-center cursor-pointer"
                >
                  <Cloud className="w-4 h-4" />
                </button>
                {showAccountMenu && (
                  <div className="absolute right-0 mt-1.5 w-64 bg-white border border-[#E6E2D8] rounded-xl shadow-lg p-3 z-50 space-y-2.5">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#57635D]">
                        Google Clinic Account
                      </div>
                      <div className="text-xs font-semibold text-[#141E1A] truncate mt-0.5">
                        {cloudUserEmail}
                      </div>
                      <p className="text-[11px] text-[#57635D] mt-1">
                        Synced across clinic devices.
                      </p>
                    </div>
                    {onSignOutGoogle && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAccountMenu(false);
                          onSignOutGoogle();
                        }}
                        className="w-full px-3 py-1.5 text-xs font-semibold text-[#141E1A] bg-[#F4F2EC] hover:bg-[#EAE6DC] rounded-lg cursor-pointer"
                      >
                        Sign Out of Google Sync
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              onSignInGoogle && (
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  disabled={cloudSyncing}
                  aria-label="Connect Cloud Sync"
                  title="Connect Cloud Sync"
                  className="w-8 h-8 rounded-lg border border-[#D4CEC0] bg-white text-[#57635D] flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  <CloudOff className="w-4 h-4" />
                </button>
              )
            )}
          </div>

          {isDoctorAdmin && (
            <button
              type="button"
              onClick={onOpenSupplyCloset}
              aria-label="Clinic Settings & Supplies"
              title="Clinic Settings & Supplies"
              className="w-8 h-8 rounded-lg border border-[#D4CEC0] bg-white text-[#164238] flex items-center justify-center cursor-pointer"
            >
              <Package className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDoctorAdmin}
            aria-label={isDoctorAdmin ? 'Switch to Assistant Mode' : 'Unlock Doctor PIN'}
            className={`px-2 h-8 text-[11px] font-semibold rounded-lg border flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              isDoctorAdmin
                ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#164238]'
                : 'bg-white border-[#D4CEC0] text-[#141E1A]'
            }`}
          >
            {isDoctorAdmin ? (
              <>
                <Unlock className="w-3.5 h-3.5" />
                <span>Dr</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>PIN</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onLockClinic}
            aria-label="Switch User / Lock"
            title="Switch User / Lock"
            className="w-8 h-8 rounded-lg text-[#57635D] hover:bg-[#F4F2EC] hover:text-[#141E1A] flex items-center justify-center cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Desktop / Tablet Header (md and up) */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 hidden md:flex items-center justify-between gap-4">
        {/* Zone 1: Crisp Typographic Wordmark + Active Staff Identity */}
        <div className="flex items-baseline gap-2.5 shrink-0">
          <span className="font-display text-lg font-semibold tracking-tight text-[#141E1A] whitespace-nowrap">
            ChartProof
          </span>
          {loggedInAssistant && !isDoctorAdmin && (
            <span className="hidden lg:inline-flex items-baseline gap-1.5 text-xs text-[#57635D] whitespace-nowrap">
              <span aria-hidden="true" className="text-[#D4CEC0]">/</span>
              <span className="font-medium text-[#141E1A]">
                {loggedInAssistant.name}
              </span>
              <span className="font-mono text-[11px] text-[#57635D] tabular-nums">
                {loggedInAssistant.number}
              </span>
            </span>
          )}
        </div>

        {/* Zone 2: Clean Architectural Workspace Tabs */}
        <nav
          aria-label="Clinical Workspaces"
          className="flex items-center gap-1 p-1 bg-[#F4F2EC] border border-[#E6E2D8] rounded-lg overflow-x-auto"
        >
          <button
            type="button"
            onClick={() => onSelectTab('builder')}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'builder'
                ? 'bg-white text-[#141E1A] shadow-2xs border border-[#E6E2D8]'
                : 'text-[#57635D] hover:text-[#141E1A] border border-transparent'
            }`}
          >
            <FileEdit className="w-3.5 h-3.5 text-[#164238]" />
            <span>Assistant Chart</span>
          </button>

          {isDoctorAdmin && (
            <button
              type="button"
              onClick={() => onSelectTab('Dr. Queue')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 tabular-nums ${
                activeTab === 'Dr. Queue'
                  ? 'bg-[#164238] text-[#F9F8F5] shadow-2xs'
                  : 'text-[#164238] hover:bg-[#EAF3F0]'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Dr Review ({drQueueCount})</span>
            </button>
          )}
        </nav>

        {/* Zone 3: Clinic Utilities */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />

          {isDoctorAdmin && onOpenReminders && (
            <button
              type="button"
              onClick={onOpenReminders}
              title="Note Reminders & iPhone Alerts"
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                pendingAssistantCount > 0
                  ? 'border-[#E6C89B] bg-[#FDF6EC] text-[#7D470B] hover:bg-[#F9ECD8]'
                  : 'border-[#D4CEC0] bg-white text-[#141E1A] hover:bg-[#F4F2EC]'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Reminders</span>
              {pendingAssistantCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-[#9A5B13] text-white text-[10px] font-bold tabular-nums">
                  {pendingAssistantCount}
                </span>
              )}
            </button>
          )}

          {/* Cloud Sync Auth Control */}
          <div className="relative">
            {cloudUserEmail ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowAccountMenu((v) => !v)}
                  title={`Cloud synced as ${cloudUserEmail}`}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#C2D9D0] bg-[#EAF3F0] text-[#164238] hover:bg-[#DDECE6] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
                >
                  <Cloud className="w-3.5 h-3.5 text-[#1A654A]" />
                  <span className="hidden xl:inline">
                    {cloudSyncing ? 'Syncing…' : 'Cloud Synced'}
                  </span>
                </button>
                {showAccountMenu && (
                  <div className="absolute right-0 mt-1.5 w-64 bg-white border border-[#E6E2D8] rounded-xl shadow-lg p-3 z-50 space-y-2.5">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#57635D]">
                        Google Clinic Account
                      </div>
                      <div className="text-xs font-semibold text-[#141E1A] truncate mt-0.5">
                        {cloudUserEmail}
                      </div>
                      <p className="text-[11px] text-[#57635D] mt-1">
                        Synced across clinic devices.
                      </p>
                    </div>
                    {onSignOutGoogle && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAccountMenu(false);
                          onSignOutGoogle();
                        }}
                        className="w-full px-3 py-1.5 text-xs font-semibold text-[#141E1A] bg-[#F4F2EC] hover:bg-[#EAE6DC] rounded-lg cursor-pointer"
                      >
                        Sign Out of Google Sync
                      </button>
                    )}
                  </div>
                )}
              </>
            ) : (
              onSignInGoogle && (
                <button
                  type="button"
                  onClick={onSignInGoogle}
                  disabled={cloudSyncing}
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D4CEC0] bg-white text-[#141E1A] hover:bg-[#F4F2EC] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CloudOff className="w-3.5 h-3.5 text-[#57635D]" />
                  <span>{cloudSyncing ? 'Connecting…' : 'Cloud Sync'}</span>
                </button>
              )
            )}
          </div>

          {isDoctorAdmin && (
            <button
              type="button"
              onClick={onOpenSupplyCloset}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D4CEC0] bg-white text-[#141E1A] hover:bg-[#F4F2EC] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <Package className="w-3.5 h-3.5 text-[#164238]" />
              <span>Clinic Settings</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDoctorAdmin}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
              isDoctorAdmin
                ? 'bg-[#EAF3F0] border-[#C2D9D0] text-[#164238] hover:bg-[#DDECE6]'
                : 'bg-white border-[#D4CEC0] text-[#141E1A] hover:border-[#164238] hover:bg-[#EAF3F0]/50'
            }`}
          >
            {isDoctorAdmin ? (
              <>
                <Unlock className="w-3.5 h-3.5" />
                <span>Doctor Mode</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Doctor PIN</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onLockClinic}
            title="Switch User / Lock"
            className="px-2.5 py-1.5 text-xs font-semibold text-[#57635D] hover:text-[#141E1A] rounded-lg hover:bg-[#F4F2EC] transition-colors whitespace-nowrap shrink-0 flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Switch User</span>
          </button>
        </div>
      </div>
    </header>
  );
};
