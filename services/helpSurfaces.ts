/**
 * Help surface opening service.
 *
 * Components never import this module *and* get imported by it, which keeps
 * the React graph acyclic: the help surfaces stay pure content, while this
 * service owns surface identity, sizing, recursion into related topics, and
 * analytics.
 */

import { createElement } from 'react';
import { openA2UISurface } from './a2uiSurfaces.ts';
import { getHelpTopic } from '../data/help/helpContent.ts';
import { trackEvent } from '../utils/analytics.ts';
import { HelpTopicSurface } from '../components/help/HelpTopicSurface.tsx';
import { HelpIndexSurface } from '../components/help/HelpIndexSurface.tsx';
import { HelpFallbackSurface } from '../components/help/HelpFallbackSurface.tsx';

export type HelpOpenSource =
  | 'surface_chrome'
  | 'aoi_header'
  | 'help_modal'
  | 'surface_console'
  | 'command'
  | 'agent'
  | 'related'
  | 'fallback';

export interface OpenHelpIndexOptions {
  initialQuery?: string;
  source?: HelpOpenSource;
}

export interface OpenHelpFallbackOptions {
  surfaceTitle?: string;
  missingTopicId?: string;
}

/**
 * Every help view shares one host window. Topics, the index, and the fallback
 * replace each other instead of stacking, so browsing guides never adds the
 * surface host's tab bar above the help window.
 */
const HELP_SURFACE_KEY = 'help-surface';

/** Open one registered help topic. Unknown ids fall through to the fallback. */
export function openHelpTopic(topicId: string, source: HelpOpenSource): string {
  const topic = getHelpTopic(topicId);
  if (!topic) return openHelpFallback({ missingTopicId: topicId });

  trackEvent('help_topic_opened', {
    topic_id: topic.id,
    source,
  });

  return openA2UISurface({
    key: HELP_SURFACE_KEY,
    definitionId: 'help-topic',
    title: topic.title,
    subtitle: topic.eyebrow,
    category: 'help',
    accent: 'cyan',
    size: 'standard',
    source,
    content: createElement(HelpTopicSurface, {
      topicId: topic.id,
      onOpenTopic: relatedId => openHelpTopic(relatedId, 'related'),
      onBrowseIndex: () => openHelpIndex({ source: 'related' }),
    }),
  });
}

/** Open the searchable guide index, optionally pre-filtered. */
export function openHelpIndex(options: OpenHelpIndexOptions = {}): string {
  const source = options.source ?? 'help_modal';
  const initialQuery = options.initialQuery?.trim() || undefined;

  trackEvent('help_index_opened', {
    source,
    ...(initialQuery ? { initial_query: initialQuery.slice(0, 80) } : {}),
  });

  return openA2UISurface({
    key: HELP_SURFACE_KEY,
    definitionId: 'help-index',
    title: 'Help & guides',
    subtitle: 'Contextual guides for the surfaces you are using',
    category: 'help',
    accent: 'cyan',
    size: 'standard',
    source,
    content: createElement(HelpIndexSurface, {
      initialQuery,
      onOpenTopic: topicId => openHelpTopic(topicId, 'related'),
    }),
  });
}

/**
 * Open the generic fallback. It uses a stable key so repeated attempts do not
 * stack identical panels.
 */
export function openHelpFallback(options: OpenHelpFallbackOptions = {}): string {
  const notFound = Boolean(options.missingTopicId);
  return openA2UISurface({
    key: HELP_SURFACE_KEY,
    definitionId: 'help-fallback',
    title: notFound ? 'Guide not found' : 'No guide for this surface yet',
    subtitle: options.surfaceTitle
      ? `Help for ${options.surfaceTitle}`
      : 'Browse the guides that exist',
    category: 'help',
    accent: 'cyan',
    size: 'compact',
    source: 'fallback',
    content: createElement(HelpFallbackSurface, {
      surfaceTitle: options.surfaceTitle,
      missingTopicId: options.missingTopicId,
      onBrowseGuides: () => openHelpIndex({ source: 'fallback' }),
    }),
  });
}
