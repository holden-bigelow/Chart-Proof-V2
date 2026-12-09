import React, { useEffect, useState } from 'react';
import type { AssistantProfile, ClinicSettings } from '../types/clinical';
import {
  ClinicalPartnerWorkspace,
  createInitialPartnerSession,
  type PartnerSessionState,
} from './ClinicalPartnerWorkspace';

interface GuidedAutoNoteViewProps {
  settings: ClinicSettings;
  defaultAssistant: AssistantProfile;
  onSendNoteToQueue: (payload: {
    label: string;
    provider: string;
    assistant: AssistantProfile;
    note: string;
  }) => void;
}

export const GuidedAutoNoteView: React.FC<GuidedAutoNoteViewProps> = ({
  settings,
  defaultAssistant,
  onSendNoteToQueue,
}) => {
  const [provider, setProvider] = useState(settings.providers[0] || 'Dr. [Primary]');
  const [assistantId, setAssistantId] = useState(defaultAssistant.id);
  const [sessionState, setSessionState] = useState<PartnerSessionState>(() =>
    createInitialPartnerSession('', '')
  );

  useEffect(() => {
    const primary = settings.providers[0];
    if (!primary) return;
    setProvider((prev) =>
      !settings.providers.includes(prev) || (prev === 'Dr. [Primary]' && primary !== 'Dr. [Primary]')
        ? primary
        : prev
    );
  }, [settings.providers]);

  const selectedAssistant =
    settings.assistants.find((a) => a.id === assistantId) ?? defaultAssistant;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-3">

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="partner-assistant"
              className="text-xs font-semibold text-slate-600"
            >
              Assistant:
            </label>
            <select
              id="partner-assistant"
              value={assistantId}
              onChange={(e) => setAssistantId(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              {settings.assistants.map((ast) => (
                <option key={ast.id} value={ast.id}>
                  {ast.name} ({ast.number})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="partner-provider"
              className="text-xs font-semibold text-slate-600"
            >
              Provider:
            </label>
            <select
              id="partner-provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900"
            >
              {settings.providers.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      <ClinicalPartnerWorkspace
        settings={settings}
        provider={provider}
        assistantName={selectedAssistant.name}
        assistantNumber={selectedAssistant.number}
        state={sessionState}
        onChangeState={setSessionState}
        mode="standalone"
        onSendStandaloneToQueue={(note, procedureSummary) => {
          onSendNoteToQueue({
            label: `${selectedAssistant.name} (${selectedAssistant.number}) · Guided · ${
              procedureSummary || 'Clinical Note'
            }`,
            provider,
            assistant: selectedAssistant,
            note,
          });
        }}
      />
    </div>
  );
};
