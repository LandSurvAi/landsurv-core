/**
 * Single source of truth for the DevOps console navigation and command palette.
 *
 * The console is presented like the in-app Settings panel: a grouped rail on
 * the left and one focused panel on the right. Groups are collapsible menus, so
 * whole swaths of internal tooling can stay folded away during a demo, and the
 * command palette still finds everything by its operational name.
 *
 * Labels are deliberately calmer than the old tab row ("Debug Settings" →
 * "Console preferences", "CACP Log" → "Message trace"). Old names live on as
 * keywords so search and muscle memory keep working.
 */

export type DevOpsTabId =
  | 'dashboard'
  | 'analytics'
  | 'billing'
  | 'audience'
  | 'recordings'
  | 'deeds'
  | 'security'
  | 'compliance'
  | 'agents'
  | 'global'
  | 'holidays'
  | 'settings'
  | 'cacp'
  | 'gatelog'
  | 'a2ui'
  | 'gateway'
  | 'lsai-awareness'
  | 'rag'
  | 'prompts'
  | 'sandbox'
  | 'calls'
  | 'deepdocs'
  | 'emails'
  | 'licenses'
  | 'symbols'
  | 'decisions';

export type DevOpsTabAccent =
  | 'cyan'
  | 'green'
  | 'rose'
  | 'teal'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'purple';

export interface DevOpsSearchSection {
  label: string;
  /** Sub-section id understood by the destination panel (Audience, SurveyBrain). */
  section?: string;
  keywords?: string[];
}

export interface DevOpsTab {
  id: DevOpsTabId;
  label: string;
  icon: string;
  group: string;
  hint: string;
  accent: DevOpsTabAccent;
  keywords: string[];
  sections?: DevOpsSearchSection[];
}

export interface DevOpsNavGroup {
  id: string;
  label: string;
  hint: string;
  /** Folded on first load so the menu opens short and demo-safe. */
  startCollapsed?: boolean;
  items: DevOpsTabId[];
}

/** Full panel catalog, ordered for day-to-day operations. */
export const DEVOPS_TABS: DevOpsTab[] = [
  {
    id: 'dashboard',
    label: 'Command deck',
    icon: '◈',
    group: 'Overview',
    hint: 'Service health, traffic and launch readiness',
    accent: 'cyan',
    keywords: ['dashboard', 'home', 'overview', 'health', 'services', 'traffic', 'billing', 'stripe', 'telemetry'],
    sections: [
      { label: 'Service health & traffic', keywords: ['frontend', 'backend', 'surveybrain', 'scout', 'claw', 'uptime', 'latency', 'probe'] },
      { label: 'Stripe billing readiness', keywords: ['billing', 'checkout', 'webhook', 'catalog', 'recaptcha'] },
      { label: 'App telemetry · 30d', keywords: ['actions', 'users', 'errors', 'response time'] },
      { label: 'Quick actions', keywords: ['refresh', 'pull global settings', 'manage agents'] },
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: '◔',
    group: 'Overview',
    hint: 'GA4 configuration, tag health and server-side delivery',
    accent: 'cyan',
    keywords: ['ga4', 'google analytics', 'measurement protocol', 'tag', 'events', 'funnel', 'checkout', 'blocked', 'health'],
    sections: [
      { label: 'GA4 stream & Measurement Protocol', keywords: ['measurement id', 'api secret', 'debug endpoint', 'server events'] },
      { label: 'Browser tag health', keywords: ['gtag', 'blocked', 'timeout', 'unconfigured', 'host'] },
      { label: 'Server-side event delivery', keywords: ['purchase', 'deed completed', 'sent', 'failed'] },
      { label: 'Checkout funnel', keywords: ['view item', 'begin checkout', 'redirect', 'purchase', 'cancelled'] },
    ],
  },
  {
    id: 'billing',
    label: 'Billing',
    icon: '▦',
    group: 'Overview',
    hint: 'Subscription ledger, MRR/churn and Team waitlist',
    accent: 'emerald',
    keywords: ['billing', 'subscriptions', 'mrr', 'churn', 'ledger', 'stripe', 'team', 'waitlist', 'seats', 'revenue'],
    sections: [
      { label: 'Subscription ledger', keywords: ['active', 'trialing', 'past due', 'canceled', 'seats', 'period end'] },
      { label: 'Team waitlist', keywords: ['email', 'company', 'seats', 'source', 'join'] },
    ],
  },
  {
    id: 'audience',
    label: 'Audience',
    icon: '◎',
    group: 'Audience & revenue',
    hint: 'Visitors, subscribers, agreements and API keys',
    accent: 'cyan',
    keywords: ['visitors', 'people', 'audience', 'fingerprint', 'device', 'subscribers', 'customers', 'accounts', 'legal', 'signatures', 'api keys', 'tokens', 'usage', 'developer claim', "it's me", 'dev session', 'dev mode', 'hotpink', 'user map', 'map', 'geo', 'location', 'city', 'country', 'concentration', 'heat'],
    sections: [
      { label: 'Visitors', section: 'visitors', keywords: ['visitor directory', 'fingerprint', 'device', 'activity', 'page views', 'ip', 'user agent', 'developer claims', 'approve claim', 'reject claim', "it's me", "it's not me", 'disable dev mode', 'exit dev session', 'stand down', 'decision 1 inspector'] },
      { label: 'Visitor map', section: 'usermap', keywords: ['user map', 'map', 'geo', 'geolocation', 'location', 'city', 'country', 'bubble', 'concentration', 'devices', 'heat'] },
      { label: 'Subscribers', section: 'subscribers', keywords: ['email', 'customers', 'accounts', 'stripe'] },
      { label: 'Legal signatures', section: 'legal', keywords: ['tos', 'consent', 'agreements'] },
      { label: 'API keys', section: 'apikeys', keywords: ['tokens', 'usage', 'last used', 'service access'] },
    ],
  },
  {
    id: 'deeds',
    label: 'Deed ledger',
    icon: '▤',
    group: 'Audience & revenue',
    hint: 'Free and keyholder deed ledger',
    accent: 'green',
    keywords: ['deeds', 'fingerprint', 'device', 'allowance', 'free deed', 'keyholder'],
    sections: [{ label: 'Deed ledger & device fingerprints', keywords: ['device', 'remaining', 'ip', 'user agent'] }],
  },
  {
    id: 'recordings',
    label: 'Recordings',
    icon: '●',
    group: 'Audience & revenue',
    hint: 'Recorder keys, launch links and session registry',
    accent: 'amber',
    keywords: ['recording', 'recorder', 'training', 'session', 'key', 'unlock', 'launch', 'lsvz', 'replay'],
    sections: [
      { label: 'Recorder keys', keywords: ['create key', 'revoke', 'expires', 'portable'] },
      { label: 'Launch unlocked app', keywords: ['launch', 'tab', 'one-time'] },
      { label: 'Session registry', keywords: ['duration', 'events', 'operator', 'metadata'] },
    ],
  },
  {
    id: 'agents',
    label: 'Agent roster',
    icon: '◇',
    group: 'Agents & models',
    hint: 'Agent roster and retirement',
    accent: 'cyan',
    keywords: ['agents', 'roster', 'models', 'retire', 'retired', 'capabilities'],
    sections: [{ label: 'Agent roster', keywords: ['model', 'status', 'retire'] }],
  },
  {
    id: 'gateway',
    label: 'AI gateway',
    icon: '⇌',
    group: 'Agents & models',
    hint: 'Kill switches for external models',
    accent: 'emerald',
    keywords: ['gateway', 'claude', 'chatgpt', 'gpt', 'grok', 'kill switch', 'platforms'],
    sections: [{ label: 'AI gateway kill switches', keywords: ['claude', 'gpt', 'grok', 'enabled'] }],
  },
  {
    id: 'lsai-awareness',
    label: 'LSAI awareness',
    icon: '◉',
    group: 'Agents & models',
    hint: 'Proactive observation kill switch, counters and local log',
    accent: 'emerald',
    keywords: [
      'lsai',
      'awareness',
      'proactive',
      'observation',
      'quick thought',
      'kill switch',
      'cold start',
      'intent',
      'aoi',
    ],
    sections: [
      { label: 'Kill switch & install defaults', keywords: ['enable', 'disable', 'kill', 'defaults'] },
      { label: 'Counters & local log', keywords: ['shown', 'dismissed', 'accepted', 'vetoed', 'failed', 'suppressed'] },
    ],
  },
  {
    id: 'prompts',
    label: 'Instruction sets',
    icon: '¶',
    group: 'Agents & models',
    hint: 'Agent system instructions without redeploy',
    accent: 'emerald',
    keywords: ['prompts', 'system prompt', 'instructions', 'edit', 'agents'],
    sections: [{ label: 'System prompt editor', keywords: ['prompt id', 'text', 'save', 'delete'] }],
  },
  {
    id: 'rag',
    label: 'SurveyBrain',
    icon: '◍',
    group: 'Agents & models',
    hint: 'Crawl, corpus and semantic search',
    accent: 'cyan',
    keywords: ['rag', 'ingest', 'crawler', 'embedding', 'pgvector', 'documents', 'search', 'scout', 'sources', 'state dot'],
    sections: [
      { label: 'Live run feed', section: 'live', keywords: ['activity', 'events', 'crawler', 'progress'] },
      { label: 'Overview', section: 'overview', keywords: ['budget', 'embedding', 'corpus', 'health'] },
      { label: 'Corpus & documents', section: 'corpus', keywords: ['documents', 'chunks', 'dedupe', 'sources'] },
      { label: 'Start ingestion', section: 'ingest', keywords: ['new run', 'sources', 'scout discovery', 'state dot', 'custom', 'pages per domain'] },
      { label: 'Semantic query', section: 'query', keywords: ['search', 'ask', 'retrieval', 'vector'] },
    ],
  },
  {
    id: 'security',
    label: 'Security events',
    icon: '◉',
    group: 'Trust & compliance',
    hint: 'MFA and authentication events',
    accent: 'rose',
    keywords: ['security', 'mfa', 'login', 'auth', 'audit', 'risk', 'events'],
    sections: [{ label: 'Authentication security events', keywords: ['mfa', 'challenge', 'failure', 'success'] }],
  },
  {
    id: 'compliance',
    label: 'Compliance',
    icon: '▣',
    group: 'Trust & compliance',
    hint: 'SOC 2 and GDPR workflows',
    accent: 'teal',
    keywords: ['soc 2', 'gdpr', 'privacy', 'retention', 'dsar', 'audit'],
    sections: [{ label: 'Compliance workflows', keywords: ['soc 2', 'gdpr', 'retention', 'request'] }],
  },
  {
    id: 'calls',
    label: 'Voicemail inbox',
    icon: '☎',
    group: 'Content & comms',
    hint: 'Homepage voicemails',
    accent: 'emerald',
    keywords: ['calls', 'voicemail', 'answering machine', 'phone', 'messages'],
    sections: [{ label: 'Voicemail inbox', keywords: ['recording', 'caller', 'transcript'] }],
  },
  {
    id: 'emails',
    label: 'Email campaigns',
    icon: '✉',
    group: 'Content & comms',
    hint: 'Feedback campaigns and automation',
    accent: 'cyan',
    keywords: ['emails', 'email', 'campaign', 'feedback', 'automation', 'send'],
    sections: [{ label: 'Email campaign manager', keywords: ['audience', 'send', 'draft'] }],
  },
  {
    id: 'symbols',
    label: 'Symbol library',
    icon: '⬡',
    group: 'Content & comms',
    hint: 'Starter symbol pack (.dxf)',
    accent: 'cyan',
    keywords: ['symbols', 'dxf', 'block', 'library', 'upload'],
    sections: [{ label: 'Starter symbol library', keywords: ['dxf', 'upload', 'categories'] }],
  },
  {
    id: 'licenses',
    label: 'Licence audit',
    icon: '⚖',
    group: 'Content & comms',
    hint: 'Third-party licences and monetization audit',
    accent: 'emerald',
    keywords: ['licenses', 'license', 'monetization', 'audit', 'third party'],
    sections: [{ label: 'Licence audit', keywords: ['dependency', 'usage', 'commercial'] }],
  },
  {
    id: 'global',
    label: 'Workspace defaults',
    icon: '◐',
    group: 'Workspace',
    hint: 'World-wide settings for every user',
    accent: 'amber',
    keywords: ['global', 'world settings', 'defaults', 'global settings', 'reset'],
    sections: [{ label: 'World settings', keywords: ['defaults', 'save', 'reset'] }],
  },
  {
    id: 'holidays',
    label: 'Holiday calendar',
    icon: '◷',
    group: 'Workspace',
    hint: 'Set when each seasonal theme starts and stops',
    accent: 'amber',
    keywords: ['holidays', 'holiday theme', 'seasonal', 'calendar', 'christmas', 'halloween', 'thanksgiving', 'new years', 'nye', 'dates', 'schedule', 'start', 'stop', 'decorations'],
    sections: [{ label: 'Holiday theme calendar', keywords: ['start', 'stop', 'season', 'decorations'] }],
  },
  {
    id: 'settings',
    label: 'Console preferences',
    icon: '⚙',
    group: 'Workspace',
    hint: 'Console diagnostics and session reset',
    accent: 'cyan',
    keywords: ['settings', 'debug', 'debug settings', 'diagnostics', 'clean session', 'reset', 'devops settings'],
    sections: [{ label: 'Debug settings & clean session', keywords: ['dev session reset', 'local storage', 'open clean session'] }],
  },
  {
    id: 'cacp',
    label: 'Message trace',
    icon: '⇄',
    group: 'Advanced',
    hint: 'Cross-agent communication traffic',
    accent: 'emerald',
    keywords: ['cacp', 'cacp log', 'inter-agent', 'messages', 'commands', 'trace', 'handlers'],
    sections: [{ label: 'CACP traffic log', keywords: ['phase', 'trace', 'policy', 'handler'] }],
  },
  {
    id: 'gatelog',
    label: 'Arrival log',
    icon: '▷',
    group: 'Advanced',
    hint: 'Gate 1 / Gate 2 visitor arrivals',
    accent: 'emerald',
    keywords: ['gate', 'gate log', 'gatelog', 'visitors', 'signed', 'unsigned', 'entry'],
    sections: [{ label: 'Visitor gate log', keywords: ['gate 1', 'gate 2', 'signed', 'unsigned'] }],
  },
  {
    id: 'a2ui',
    label: 'Surface registry',
    icon: '▦',
    group: 'Advanced',
    hint: 'Internal surface catalog',
    accent: 'cyan',
    keywords: ['a2ui', 'surfaces', 'manifest', 'cacp', 'review', 'components'],
    sections: [{ label: 'A2UI surfaces', keywords: ['manifest', 'review', 'catalog'] }],
  },
  {
    id: 'sandbox',
    label: 'Geometry check',
    icon: '∑',
    group: 'Advanced',
    hint: 'Boundary and closure math engine',
    accent: 'emerald',
    keywords: ['math sandbox', 'boundary', 'closure', 'math', 'calculation', 'test'],
    sections: [{ label: 'Boundary / closure calculator', keywords: ['traverse', 'misclosure', 'area'] }],
  },
  {
    id: 'deepdocs',
    label: 'Platform notes',
    icon: '▥',
    group: 'Advanced',
    hint: 'Under-the-hood system documentation',
    accent: 'violet',
    keywords: ['deep docs', 'deepdocs', 'documentation', 'architecture', 'scout', 'surveybrain', 'cacp', 'security'],
    sections: [
      { label: 'Scout browser fleet (Claw consolidated)', keywords: ['claw', 'browser', 'playwright', 'tools', 'consolidation'] },
      { label: 'SurveyBrain architecture', keywords: ['crawler', 'embedding', 'pgvector'] },
    ],
  },
  {
    id: 'decisions',
    label: 'Decision log',
    icon: '⚑',
    group: 'Advanced',
    hint: 'Why the build, repository and release rules exist',
    accent: 'violet',
    keywords: ['decision log', 'decisions', 'adr', 'architecture decision record', 'engineering decisions', 'why', 'build machine', 'docker context', 'release metadata', 'repository hygiene', 'legal entity'],
    sections: [
      { label: 'Decision register', keywords: ['build', 'deploy', 'repository', 'versioning', 'legal'] },
    ],
  },
];

/**
 * Rail menu. Groups are collapsible; the Advanced group starts folded so the
 * console opens on a short, demo-safe menu instead of every internal tool.
 */
export const DEVOPS_NAV_GROUPS: DevOpsNavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    hint: 'Health and traffic at a glance',
    items: ['dashboard', 'analytics', 'billing'],
  },
  {
    id: 'audience',
    label: 'Audience & revenue',
    hint: 'Visitors, deeds and recorder sessions',
    items: ['audience', 'deeds', 'recordings'],
  },
  {
    id: 'agents',
    label: 'Agents & models',
    hint: 'Roster, gateway switches, instructions and knowledge',
    items: ['agents', 'gateway', 'lsai-awareness', 'prompts', 'rag'],
  },
  {
    id: 'trust',
    label: 'Trust & compliance',
    hint: 'Security events and privacy workflows',
    items: ['security', 'compliance'],
  },
  {
    id: 'content',
    label: 'Content & comms',
    hint: 'Voicemail, campaigns, symbols and licences',
    startCollapsed: true,
    items: ['calls', 'emails', 'symbols', 'licenses'],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    hint: 'World defaults and console preferences',
    items: ['global', 'holidays', 'settings'],
  },
  {
    id: 'advanced',
    label: 'Advanced',
    hint: 'Internal traces, registries and references',
    startCollapsed: true,
    items: ['cacp', 'gatelog', 'a2ui', 'sandbox', 'deepdocs', 'decisions'],
  },
];

export const DEVOPS_TAB_BY_ID: Record<DevOpsTabId, DevOpsTab> = DEVOPS_TABS.reduce(
  (catalog, tab) => ({ ...catalog, [tab.id]: tab }),
  {} as Record<DevOpsTabId, DevOpsTab>,
);

export function getDevOpsNavGroup(tabId: DevOpsTabId): DevOpsNavGroup | undefined {
  return DEVOPS_NAV_GROUPS.find((group) => group.items.includes(tabId));
}

export interface DevOpsNavSubItem {
  id: string;
  label: string;
}

/** Unique in-panel sections a tab can jump to, for the rail submenu. */
export function getDevOpsNavSubItems(tab: DevOpsTab): DevOpsNavSubItem[] {
  if (!tab.sections) return [];
  const seen = new Set<string>();
  const items: DevOpsNavSubItem[] = [];
  for (const section of tab.sections) {
    if (!section.section || seen.has(section.section)) continue;
    seen.add(section.section);
    items.push({ id: section.section, label: section.label });
  }
  return items;
}

/** Active-item styles are static strings so Tailwind keeps every class. */
export const DEVOPS_TAB_ACTIVE: Record<DevOpsTabAccent, string> = {
  cyan: 'border-cyan-400/40 bg-cyan-400/10 text-cyan-200',
  green: 'border-green-400/40 bg-green-400/10 text-green-200',
  rose: 'border-rose-400/40 bg-rose-400/10 text-rose-200',
  teal: 'border-teal-400/40 bg-teal-400/10 text-teal-200',
  emerald: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200',
  amber: 'border-amber-400/40 bg-amber-400/10 text-amber-200',
  violet: 'border-violet-400/40 bg-violet-400/10 text-violet-200',
  purple: 'border-purple-400/40 bg-purple-400/10 text-purple-200',
};
