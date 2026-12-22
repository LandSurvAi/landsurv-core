import React, { useState, useRef, useEffect, useCallback, useSyncExternalStore } from 'react';
import { type ChatMessage, MessageRole, AgentType, useAgent, useUI } from '../types.ts';
import { useUIState } from '../contexts/UIStateContext.tsx';
import { SendIcon, BrainCircuitIcon, StopIcon, LsvzIcon, DxfAnalyzerIcon, LightbulbIcon, CourthouseIcon, RoadIcon, PlumbBobIcon, DocumentDuplicateIcon, ChevronDownIcon, ChevronUpIcon, FolderIcon, DocumentTextIcon, CrosshairsIcon, CameraIcon, ArrowUpTrayIcon, ChevronDoubleRightIcon, GisAgentIcon, SparklesIcon } from './icons.tsx';
import SuggestedQuestions from './SuggestedQuestions.tsx';
import { ToolsDrawer } from './ToolsDrawer.tsx';
import { agentConfig, agentThemeColors } from '../constants/agents.ts';
import { formatRelayTag } from '../services/conversationIdentity.ts';
import { sanitizeZoningAnswer } from '../utils/zoningRender.ts';
import { formatChatHtml } from '../utils/chatHtml.ts';
import { A2UISurface } from './A2UISurface.tsx';
import { LsaiAwarenessCard } from './LsaiAwarenessCard.tsx';
import { lsaiAwarenessStore, recordAwarenessMetric, requestAwarenessIntent } from '../services/lsaiAwareness.ts';
import { MARKUP_TARGET_LABELS } from '../utils/markupPen.ts';

interface ChatInterfaceProps {
  messages: ChatMessage[];
  onSendMessage: (query: string) => void;
  onStopGenerating: () => void;
  isLoading: boolean;
  suggestedQuestions: string[];
  onToggleExpand: (msgIndex: number) => void;
  thinkingTime: number;
  currentModelName?: string;
  headerControls?: React.ReactNode;
  toolsContent?: React.ReactNode;
  toolsIcon?: React.ReactNode;
  toolsTitle?: string;
  chatBarAccessories?: React.ReactNode;
  dockedContent?: React.ReactNode;
  toolsRowAccessories?: React.ReactNode;
  /** Force Agent test override; the only state where the panel stops reading LSAI. */
  forcedAgent?: AgentType | null;
}

const MODEL_LABELS: Record<string, string> = {
    'gemini-3.7-flash': 'Gemini 3.7 Flash',
    'gemini-3.8-flash': 'Gemini 3.8 Flash',
    'gemini-4-neon': 'Gemini 4 Neon',
    'gemini-helium': 'Gemini Helium',
    'gemini-4-carbon': 'Gemini 4 Carbon',
    'gemini-4-argon': 'Gemini 4 Argon',
    'gemini-3.5-flash-lite': 'Gemini 3.5 Flash Lite',
    'claude-sonnet-5': 'Claude Sonnet 5',
    'claude-opus-5': 'Claude Opus 5',
    'claude-fable-5': 'Claude Fable 5',
};

function formatModelDisplay(id?: string): string {
    if (!id) return '';
    return MODEL_LABELS[id] || id;
}

const agentLabels: { [key in AgentType]?: string } = {
    [AgentType.RAW_REPLAY]: 'Raw Replay',
    [AgentType.DEED_READER]: 'Boundary Agent',
    [AgentType.CENTERLINE_STATIONING]: 'Stationing & CL',
    [AgentType.POINT_EDITOR]: 'Point Editor',
    [AgentType.GPS_STAKEOUT]: 'GPS Rover',
    [AgentType.FIELD_BOOK]: 'Field Book',
    [AgentType.LSVZ_AGENT]: 'LSAI Agent',
    [AgentType.CIVIL_PLAN_EXPERT]: 'Civil Plan Expert',
    [AgentType.DXF_ANALYZER]: 'DXF Agent',
    [AgentType.IMAGE_ANALYZER]: 'Image Analyzer',
    [AgentType.GIS_AGENT]: 'GIS Agent',
    [AgentType.STEEP_SLOPE_AGENT]: 'Steep Slope',
    [AgentType.COGO_AGENT]: 'COGO',
};

const themeClasses: { [key in AgentType]?: { gradient: string; accent: string; }} = {
    [AgentType.RAW_REPLAY]: { gradient: 'from-cyan-500 to-blue-600', accent: 'accent-cyan-500' },
    [AgentType.DEED_READER]: { gradient: 'from-green-500 to-emerald-600', accent: 'accent-green-500' },
    [AgentType.CIVIL_PLAN_EXPERT]: { gradient: 'from-orange-500 to-amber-600', accent: 'accent-orange-500' },
    [AgentType.DXF_ANALYZER]: { gradient: 'from-indigo-500 to-violet-600', accent: 'accent-indigo-500' },
    [AgentType.GIS_AGENT]: { gradient: 'from-teal-500 to-cyan-600', accent: 'accent-teal-500' },
    [AgentType.STEEP_SLOPE_AGENT]: { gradient: 'from-orange-500 to-red-600', accent: 'accent-orange-500' },
    [AgentType.CENTERLINE_STATIONING]: { gradient: 'from-purple-500 to-violet-600', accent: 'accent-purple-500' },
    [AgentType.POINT_EDITOR]: { gradient: 'from-yellow-500 to-amber-600', accent: 'accent-yellow-500' },
    [AgentType.GPS_STAKEOUT]: { gradient: 'from-blue-500 to-indigo-600', accent: 'accent-blue-500' },
    [AgentType.IMAGE_ANALYZER]: { gradient: 'from-red-500 to-orange-600', accent: 'accent-red-500' },
    [AgentType.LSVZ_AGENT]: { gradient: 'from-cyan-500 to-emerald-500', accent: 'accent-cyan-500' },
    [AgentType.COGO_AGENT]: { gradient: 'from-violet-500 to-purple-600', accent: 'accent-violet-500' },
};

export const ChatInterface: React.FC<ChatInterfaceProps> = ({ 
  messages, 
  onSendMessage, 
  onStopGenerating, 
  isLoading, 
  suggestedQuestions, 
  onToggleExpand, 
  thinkingTime, 
  currentModelName, 
  headerControls, 
  toolsContent, 
  toolsIcon, 
  toolsTitle, 
  chatBarAccessories,
  dockedContent,
  toolsRowAccessories,
  forcedAgent = null,
}) => {
  const [input, setInput] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const { activeAgent } = useAgent();
  const { toggleChatPanel } = useUI();
  const { isToolsDrawerOpen, setIsToolsDrawerOpen } = useUIState();
  const awarenessStore = useSyncExternalStore(
    lsaiAwarenessStore.subscribe,
    lsaiAwarenessStore.getSnapshot,
    lsaiAwarenessStore.getSnapshot,
  );

  const handleSend = () => {
    if (input.trim()) {
      onSendMessage(input.trim());
      setInput('');
      setShowSuggestions(false);
      // Close chat panel after sending message on mobile to show FAB
      toggleChatPanel();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading, showSuggestions]);

  // Escape closes the suggested-prompts popover.
  useEffect(() => {
    if (!showSuggestions) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setShowSuggestions(false);
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [showSuggestions]);

  const isForced = Boolean(forcedAgent);
  const calledInAgent = !isForced && activeAgent && activeAgent !== AgentType.LSVZ_AGENT ? activeAgent : null;
  const calledInLabel = calledInAgent ? (agentConfig[calledInAgent]?.label || calledInAgent) : null;
  const conversationAgent = isForced ? forcedAgent! : AgentType.LSVZ_AGENT;
  const agentLabel = isForced ? (agentConfig[forcedAgent!]?.label || forcedAgent!) : 'LSAI';
  const AgentIcon = agentConfig[conversationAgent]?.icon || LsvzIcon;
  const CalledInIcon = calledInAgent ? agentConfig[calledInAgent]?.icon : null;
  const accentColor = agentThemeColors[isForced ? forcedAgent! : (calledInAgent ?? AgentType.LSVZ_AGENT)] || '#94a3b8';

  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');

  const handleCopyConversation = useCallback(async () => {
    const stripHtml = (s: string) => s.replace(/<br\s*\/?>(\s*)/gi, '\n').replace(/<[^>]+>/g, '');
    const lines: string[] = [];
    lines.push('# LandSurv.ai Conversation Export');
    lines.push(`Agent: ${agentLabel}${calledInLabel ? ` (called in: ${calledInLabel})` : isForced ? ' (forced)' : ''}`);
    lines.push(`Exported: ${new Date().toISOString()}`);
    lines.push(`URL: ${typeof window !== 'undefined' ? window.location.href : 'n/a'}`);
    lines.push(`UserAgent: ${typeof navigator !== 'undefined' ? navigator.userAgent : 'n/a'}`);
    lines.push(`Messages: ${messages.length}`);
    lines.push('');
    messages.forEach((msg, i) => {
      const role = msg.role === MessageRole.USER ? 'USER' : 'ASSISTANT';
      lines.push(`## [${i + 1}] ${role}`);
      if (msg.thinking) {
        lines.push('<details><summary>thinking</summary>');
        lines.push('');
        lines.push(stripHtml(msg.thinking));
        lines.push('');
        lines.push('</details>');
      }
      const body = msg.result || msg.text || '';
      lines.push(stripHtml(body));
      if (msg.sources && msg.sources.length > 0) {
        lines.push('');
        lines.push('### Sources');
        msg.sources.forEach((src: any, idx: number) => {
          const title = src?.title || src?.name || 'source';
          const uri = src?.uri || src?.url || '';
          lines.push(`- [${idx + 1}] ${title}${uri ? ` — ${uri}` : ''}`);
        });
      }
      lines.push('');
    });
    const text = lines.join('\n');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopyStatus('copied');
    } catch (err) {
      console.error('[ChatInterface] copy conversation failed', err);
      setCopyStatus('error');
    }
    setTimeout(() => setCopyStatus('idle'), 1800);
  }, [messages, activeAgent, agentLabel, calledInLabel, isForced]);
  const modelLabel = formatModelDisplay(currentModelName);
  
  // DEBUG: Log tools content
  useEffect(() => {
    console.log('[ChatInterface] activeAgent:', activeAgent, 'toolsContent:', !!toolsContent, 'toolsTitle:', toolsTitle);
  }, [activeAgent, toolsContent, toolsTitle]);

  return (
    <>
      <ToolsDrawer
        isOpen={isToolsDrawerOpen}
        onToggle={() => setIsToolsDrawerOpen(!isToolsDrawerOpen)}
        title={toolsTitle || 'Tools'}
        icon={toolsIcon}
      >
        {toolsContent}
      </ToolsDrawer>

      <div className="flex flex-col h-full bg-[#0a0f16] text-gray-200 light-theme:bg-gray-100 light-theme:text-gray-800">
        <header className="flex-shrink-0 border-b border-white/[0.06] bg-[#080d14] light-theme:border-gray-300/40 light-theme:bg-white">
          <div className="flex h-12 items-center justify-between gap-2 px-2.5">
            <div className="flex min-w-0 items-center gap-2">
              {AgentIcon && (
                <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md border border-white/[0.07] bg-white/[0.03] light-theme:border-gray-300 light-theme:bg-gray-50">
                  <AgentIcon className="h-[15px] w-[15px]" style={{ color: accentColor }} />
                </span>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <span aria-hidden="true" className="h-px w-3 shrink-0 rounded-full" style={{ backgroundColor: accentColor, boxShadow: `0 0 8px ${accentColor}66` }} />
                    <span className="truncate text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: accentColor, textShadow: `0 0 14px ${accentColor}55` }}>{agentLabel}</span>
                    <span aria-hidden="true" className="shrink-0 text-[9px]" style={{ color: `${accentColor}cc` }}>✦</span>
                  </span>
                  {calledInLabel && CalledInIcon && (
                    <span
                      className="inline-flex items-center gap-1 rounded-full border px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-[0.1em]"
                      style={{ color: accentColor, borderColor: `${accentColor}55`, backgroundColor: `${accentColor}14` }}
                    >
                      <CalledInIcon className="h-2.5 w-2.5" />
                      called in
                    </span>
                  )}
                  {isLoading && (
                    <span
                      className="flex items-center gap-1 rounded-full border border-white/25 bg-white/[0.06] px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-[0.12em] text-white/75"
                    >
                      <span className="h-1 w-1 animate-pulse rounded-full" style={{ backgroundColor: accentColor }} />
                      Working
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500 light-theme:text-gray-500">
                  <span>Agent</span>
                  <span className="text-slate-700 light-theme:text-gray-400">/</span>
                  <span className="truncate text-slate-400 light-theme:text-gray-600">{modelLabel || 'Auto'}</span>
                  {(calledInLabel || isForced) && (
                    <>
                      <span className="text-slate-700 light-theme:text-gray-400">·</span>
                      <span className="truncate" style={{ color: accentColor }}>
                        {isForced ? `forced: ${agentLabel}` : `called in: ${calledInLabel}`}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="flex flex-shrink-0 items-center gap-0.5">
              <button
                  onClick={handleCopyConversation}
                  disabled={messages.length === 0}
                  className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:cursor-not-allowed disabled:opacity-40 light-theme:hover:bg-gray-100 light-theme:hover:text-gray-900 ${
                    copyStatus === 'copied'
                      ? 'text-white/80'
                      : copyStatus === 'error'
                        ? 'text-red-400'
                        : 'text-slate-500 hover:bg-white/[0.06] hover:text-slate-200 light-theme:text-gray-500'
                  }`}
                  title={copyStatus === 'copied' ? 'Copied!' : copyStatus === 'error' ? 'Copy failed' : 'Copy conversation (for AI debugging)'}
              >
                  <DocumentDuplicateIcon className="h-4 w-4" />
              </button>
              <button
                  onClick={toggleChatPanel}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-white/[0.06] hover:text-slate-200 light-theme:text-gray-500 light-theme:hover:bg-gray-100 light-theme:hover:text-gray-900"
                  title="Hide Chat"
              >
                  <ChevronDownIcon className="h-4 w-4 md:hidden" />
                  <ChevronDoubleRightIcon className="h-4 w-4 hidden md:block" />
              </button>
            </div>
          </div>
          {headerControls && (
            <div className="scrollbar-hide flex items-center gap-1 overflow-x-auto border-t border-white/[0.04] px-2.5 py-1.5 light-theme:border-gray-200">
              {headerControls}
            </div>
          )}
      </header>

      {/* Docked workspace panel (e.g. Boundary Dialog) */}
      {dockedContent && (
        <div className="flex-shrink-0 border-b border-white/[0.07] bg-[#080d14] overflow-hidden flex flex-col shadow-lg transition-all">
          {dockedContent}
        </div>
      )}

      <div className="flex-grow overflow-y-auto px-3.5 py-4 space-y-4">
        {messages.length === 0 && !isLoading && (
          <div className="flex h-full min-h-[320px] flex-col items-center justify-center px-4 text-center">
            <div
              className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] light-theme:border-gray-300 light-theme:bg-gray-50"
              style={{ boxShadow: `inset 0 0 0 1px ${accentColor}18` }}
            >
              {AgentIcon ? (
                <AgentIcon className="h-5 w-5" style={{ color: accentColor }} />
              ) : (
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: accentColor }} />
              )}
            </div>
            <p className="text-[9px] font-bold uppercase tracking-[0.22em] text-slate-500">Agent Workspace</p>
            <h2
              className="mt-1.5 text-[15px] font-black uppercase tracking-[0.14em]"
              style={{ color: accentColor, textShadow: `0 0 18px ${accentColor}55` }}
            >
              {agentLabel}
            </h2>
            <p className="mt-1 max-w-[250px] text-[11px] leading-relaxed text-slate-500 light-theme:text-gray-500">
              Ready for a task — ask a question, paste notes, or attach a file to begin.
            </p>
            {suggestedQuestions.length > 0 && (
              <div className="mt-5 w-full max-w-[300px] space-y-1.5">
                {suggestedQuestions.slice(0, 3).map((question) => (
                  <button
                    key={question}
                    onClick={() => onSendMessage(question)}
                    className="w-full rounded-md border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-left text-[11px] leading-snug text-slate-400 transition-colors hover:border-white/[0.13] hover:bg-white/[0.045] hover:text-slate-200 light-theme:border-gray-300 light-theme:bg-white light-theme:text-gray-600 light-theme:hover:bg-gray-100 light-theme:hover:text-gray-900"
                  >
                    {question}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {messages.map((msg, index) => (
          <div key={index} className={`flex min-w-0 flex-col gap-1 ${msg.role === MessageRole.USER ? 'items-end' : 'items-start'}`}>
            {msg.role === MessageRole.USER ? (
              <span className="px-1 text-[9px] font-bold uppercase tracking-[0.16em] text-white/40 light-theme:text-gray-400">You</span>
            ) : (
              <span className="inline-flex items-center gap-2 px-1">
                <span
                  aria-hidden="true"
                  className="h-[2px] w-5 rounded-full bg-white/80"
                  style={{ boxShadow: '0 0 8px rgba(255,255,255,0.3)' }}
                />
                <span
                  className="text-[10px] font-black uppercase leading-none tracking-[0.22em]"
                  style={{ color: accentColor, textShadow: `0 0 14px ${accentColor}66` }}
                >
                  {agentLabel}
                </span>                  <span aria-hidden="true" className="text-[9px] leading-none" style={{ color: `${accentColor}cc` }}>✦</span>
                  {msg.relay && (
                    <span className="rounded border border-white/15 bg-white/[0.04] px-1.5 py-[1px] text-[8px] font-semibold uppercase tracking-[0.1em] text-white/55 light-theme:border-gray-300 light-theme:bg-gray-100 light-theme:text-gray-600">
                      {formatRelayTag(msg.relay.agent, msg.relay.composedBy)}
                    </span>
                  )}
                </span>
              )}
            <div className={`min-w-0 max-w-[94%] md:max-w-xl p-3 rounded-lg overflow-hidden ${msg.role === MessageRole.USER ? 'bg-[#1a2431] text-slate-100 rounded-br-none border border-white/[0.08]' : 'bg-[#0f1620] text-slate-200 rounded-bl-none border border-white/[0.07] light-theme:bg-gray-200 light-theme:text-gray-800'}`}>
              {msg.role === MessageRole.MODEL && formatModelDisplay(msg.model || currentModelName) && (
                <div className="mb-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-semibold tracking-wide bg-white/[0.05] text-white/70 border border-white/15 light-theme:bg-gray-100 light-theme:text-gray-600 light-theme:border-gray-300">
                    <SparklesIcon className="w-3 h-3 text-white/55" />
                    <span>{formatModelDisplay(msg.model || currentModelName)}</span>
                </div>
              )}
              {msg.markupAttachment && (
                <figure className="mb-2 overflow-hidden rounded-md border border-white/15 bg-white/[0.03]" data-testid="markup-attachment-card">
                  {msg.markupAttachment.thumbnailDataUrl && (
                    <img
                      src={msg.markupAttachment.thumbnailDataUrl}
                      alt={`Markup with ${msg.markupAttachment.strokeCount} stroke${msg.markupAttachment.strokeCount === 1 ? '' : 's'}`}
                      className="h-24 w-full object-cover"
                    />
                  )}
                  <figcaption className="flex flex-wrap items-center gap-1.5 px-2 py-1">
                    <span className="text-[10px] font-semibold text-white/85">
                      Markup · {msg.markupAttachment.strokeCount} stroke{msg.markupAttachment.strokeCount === 1 ? '' : 's'}
                    </span>
                    <span className="text-[9px] text-white/50">
                      {msg.markupAttachment.bySemantic.change} change · {msg.markupAttachment.bySemantic.add} add · {msg.markupAttachment.bySemantic.verify} verify
                    </span>
                    <span className="ml-auto rounded-full border border-white/20 px-1.5 py-[1px] text-[8px] font-semibold uppercase tracking-[0.08em] text-white/60">
                      {MARKUP_TARGET_LABELS[msg.markupAttachment.target]}
                    </span>
                  </figcaption>
                </figure>
              )}
              {msg.thinking && (
                <div className="mb-2">
                    <button onClick={() => onToggleExpand(index)} className="flex items-center gap-1 text-xs text-gray-400 font-semibold mb-1">
                        {msg.isExpanded ? <ChevronUpIcon className="w-3 h-3"/> : <ChevronDownIcon className="w-3 h-3"/>}
                        AI's Thought Process
                    </button>
                    {msg.isExpanded && <p className="text-xs text-gray-400 border-l-2 border-gray-500 pl-2" dangerouslySetInnerHTML={{ __html: formatChatHtml(msg.thinking) }} />}
                </div>
              )}
              {msg.lsaiAwareness ? (
                <LsaiAwarenessCard
                  mode="inline"
                  visibleOffers={awarenessStore.visibleOffers}
                  observation={{
                    eventId: msg.lsaiAwareness.eventId,
                    kind: msg.lsaiAwareness.kind,
                    text: msg.text || msg.result || '',
                    why: msg.lsaiAwareness.why,
                    facts: msg.lsaiAwareness.facts,
                    offers: msg.lsaiAwareness.offers ?? [],
                    createdAt: msg.lsaiAwareness.createdAt,
                    presentation: 'inline',
                  }}
                  onOffer={offer => {
                    if (msg.lsaiAwareness) recordAwarenessMetric(msg.lsaiAwareness.kind, 'accepted');
                    onSendMessage(offer.prompt);
                  }}
                  onIntent={intent => {
                    if (msg.lsaiAwareness) recordAwarenessMetric(msg.lsaiAwareness.kind, 'accepted');
                    requestAwarenessIntent(intent);
                    onSendMessage(intent);
                  }}
                  onMute={() => lsaiAwarenessStore.mute()}
                />
              ) : (
              <div
                dir="auto"
                className="text-[13px] leading-relaxed break-words [overflow-wrap:anywhere] [&>*]:max-w-full [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:whitespace-pre-wrap [&_code]:break-words [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto"
                dangerouslySetInnerHTML={{ __html: (() => {
                const raw = msg.result || msg.text || '';
                if (activeAgent === AgentType.ZONING_AGENT && msg.role === MessageRole.MODEL) {
                  const cleaned = sanitizeZoningAnswer(raw);
                  if (!cleaned) {
                    // Bubble stripped to nothing (e.g. mid-hop while only claw
                    // directives have streamed). Show a subtle live hint.
                    return '<span class="text-gray-500 italic">Researching live ordinance… (see Scout status)</span>';
                  }
                  return formatChatHtml(cleaned);
                }
                return formatChatHtml(raw);
              })() }}
              />
              )}

              {/* A2UI Interactive Surface (uploads, intake, and data explorers) */}
              {msg.a2ui && msg.a2ui.kind !== 'intake-prompt' && !msg.a2ui.quickThoughtOnly && (
                <A2UISurface payload={msg.a2ui} />
              )}

              {/* Interactive clarifying question options */}
              {msg.questionOptions && msg.questionOptions.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-gray-700/60 light-theme:border-gray-300/60">
                  <div className="text-[11px] font-semibold text-gray-400 mb-2 flex items-center gap-1.5 light-theme:text-gray-600">
                    <LightbulbIcon className="w-3.5 h-3.5 text-white/60" />
                    <span>Select an option:</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {msg.questionOptions.map((opt, optIdx) => (
                      <button
                        key={optIdx}
                        onClick={() => onSendMessage(opt)}
                        disabled={isLoading}
                        className="text-xs px-3 py-1.5 rounded-md font-medium text-left transition-all bg-white/[0.04] text-white/80 border border-white/15 hover:bg-white/[0.08] hover:border-white/30 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed light-theme:bg-white light-theme:text-gray-700 light-theme:border-gray-300 light-theme:hover:bg-gray-100 shadow-sm"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              
              {/* View Sources button for intelligent search results */}
              {msg.sources && msg.sources.length > 0 && (
                <div className="mt-3 pt-3 border-t border-gray-600">
                  <details className="group">
                    <summary className="cursor-pointer text-xs text-white/70 hover:text-white flex items-center gap-1">
                      <svg className="w-3 h-3 transition-transform group-open:rotate-90" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                      View Sources ({msg.sources.length} page{msg.sources.length !== 1 ? 's' : ''})
                    </summary>
                    <div className="mt-2 space-y-1.5">
                      {msg.sources.map((source: any, idx: number) => (
                        <div key={idx} className="text-xs">
                          <a 
                            href={source.url} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="text-white/70 hover:text-white hover:underline flex items-center gap-1"
                          >
                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                            </svg>
                            {source.searchTitle || source.url.split('/').pop() || 'Ordinance Page'}
                          </a>
                          {source.wordCount && (
                            <span className="text-gray-500 ml-4">
                              ({source.wordCount.toLocaleString()} words extracted)
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              )}
            </div>
          </div>
        ))}
        {isLoading && messages[messages.length - 1]?.role === MessageRole.MODEL && (
          <div className="flex items-start gap-3 justify-start">
            <div className="max-w-xl p-3 rounded-lg bg-[#0f1620] text-slate-200 rounded-bl-none border border-white/[0.07] light-theme:bg-gray-200 light-theme:text-gray-800">
                <div className="flex items-center gap-2">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse" style={{ animationDelay: '0s' }}></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse" style={{ animationDelay: '0.2s' }}></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse" style={{ animationDelay: '0.4s' }}></div>
                    <span className="text-xs text-gray-400 ml-2">({(thinkingTime / 1000).toFixed(1)}s)</span>
                </div>
            </div>
          </div>
        )}
        {showSuggestions && <SuggestedQuestions questions={suggestedQuestions} onQuestionSelect={(q) => { onSendMessage(q); setShowSuggestions(false); toggleChatPanel(); }} fontSize={14} activeAgent={activeAgent} />}
        <div ref={messagesEndRef} />
      </div>

      <div className="flex-shrink-0 border-t border-white/[0.06] bg-[#080d14]/80 px-3 py-2.5 light-theme:border-gray-300 light-theme:bg-white/50">
        {/* Accessories / Action Buttons row immediately above chat bar */}
        {chatBarAccessories && (
          <div className="mb-2">
            {chatBarAccessories}
          </div>
        )}

        {/* Tools Row - Above input */}
        {(toolsContent || toolsRowAccessories) && (
          <div className="flex items-center gap-2 mb-2 pl-2 flex-wrap">
            {toolsContent && (
              <button
                onClick={() => setIsToolsDrawerOpen(!isToolsDrawerOpen)}
                className={`inline-flex h-6 items-center gap-1.5 rounded border px-2 text-[10px] font-semibold uppercase tracking-[0.1em] transition-colors ${
                  isToolsDrawerOpen
                    ? 'bg-white/[0.06]'
                    : 'border-white/[0.08] bg-white/[0.03] hover:border-white/[0.14] hover:bg-white/[0.06]'
                } light-theme:border-gray-300 light-theme:bg-gray-100`}
                style={{
                  color: accentColor,
                  borderColor: isToolsDrawerOpen ? accentColor : undefined,
                }}
                title="Toggle Tools"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                </svg>
                <span>{toolsTitle || 'Tools'}</span>
              </button>
            )}
            {toolsRowAccessories}
          </div>
        )}

        <div className="relative rounded-lg border border-white/[0.06] bg-[#121a23] p-1 transition-colors focus-within:border-white/[0.14] light-theme:bg-gray-200">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Ask ${agentLabel} anything...`}
            rows={1}
            className="w-full bg-transparent text-slate-200 resize-none focus:outline-none p-2.5 pr-24 text-[13px] light-theme:text-gray-800"
            style={{ minHeight: '40px' }}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-2">
            {suggestedQuestions.length > 0 && (
                <button 
                  onClick={() => setShowSuggestions(p => !p)} 
                  className={`p-2 text-white/60 hover:bg-white/[0.06] rounded-full ${!showSuggestions ? 'animate-pulse' : ''}`}
                  title="Suggested Questions"
                >
                    <LightbulbIcon className="w-5 h-5"/>
                </button>
            )}
            {isLoading ? (
              <button onClick={onStopGenerating} className="p-2 text-red-400 bg-red-800/50 rounded-full hover:bg-red-700/50" title="Stop Generating">
                <StopIcon className="w-5 h-5" />
              </button>
            ) : (
              <button
                onClick={handleSend}
                disabled={!input.trim()}
                className="flex h-7 w-7 items-center justify-center rounded-md border transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                style={{ backgroundColor: `${accentColor}26`, borderColor: `${accentColor}55`, color: accentColor }}
                title="Send Message"
              >
                <SendIcon className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
    </>
  );
};