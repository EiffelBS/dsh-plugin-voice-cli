/**
 * Browser entry for dsh-plugin-voice-cli.
 *
 * Registers the microphone action in the composer toolbar and the plugin's
 * configuration page on its bundle detail view. Both mount through DSH slots,
 * so the shell owns layout, theme and lifecycle.
 */
import { PACKAGE_NAME } from '../protocol.ts'
import { ListenMessageButton } from './ListenMessageButton.tsx'
import { de, en, es, fr, ja, NS, pt, ru, zh } from './locales.ts'
import { SettingsPage } from './SettingsPage.tsx'
import { openShortcutReference, registerVoiceShortcuts, type ShortcutsServiceLike } from './shortcuts.ts'
import { VoiceButton } from './VoiceButton.tsx'

export const inject = ['slots', 'locale', 'shortcuts']

interface ClientContext {
  effect(work: () => (() => void) | void, label?: string): void
  get(name: string): unknown
  locale: {
    register(ns: string, dicts: Record<string, Record<string, string>>): () => void
    bind?(ns: string): (key: string) => string
    getLocale?(): { active: string }
    getSnapshot?(): { active: string }
  }
  shortcuts: ShortcutsServiceLike
  slots: {
    inject(key: string, callback: () => () => void): () => void
    register(options: Record<string, unknown>, component: unknown): () => void
    snapshot?(root?: string): unknown
  }
}

function activeLocale(ctx: ClientContext): string {
  try {
    return ctx.locale.getLocale?.().active ?? ctx.locale.getSnapshot?.().active ?? 'en'
  } catch {
    return 'en'
  }
}

/** Register locale dictionaries, the composer microphone button, and the settings card. */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { en, fr, de, es, ja, pt, ru, zh }), 'voice-cli: locale dictionaries')
  const labelFor = (key: string): string => {
    try {
      const bound = ctx.locale.bind?.(NS)
      if (typeof bound === 'function') return bound(key)
    } catch {
      /* fall back to the bundled English label */
    }
    return (en as Record<string, string>)[key] ?? key
  }
  ctx.effect(() => registerVoiceShortcuts(ctx.shortcuts, labelFor), 'voice-cli: keyboard shortcuts')

  const actions = {
    openSettings: (): boolean => {
      const navigation = ctx.get('pluginNavigation') as { openBundle?: (name: string) => void } | undefined
      if (typeof navigation?.openBundle !== 'function') return false
      navigation.openBundle(PACKAGE_NAME)
      return true
    },
    openShortcuts: (): boolean => openShortcutReference(ctx.shortcuts),
  }

  ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
    name: 'conversation.input.activity',
    locale: NS,
    inject: () => actions,
  }, VoiceButton))

  // Read a finalized assistant message aloud, beside its copy/branch actions.
  ctx.slots.inject('conversation.chat.assistant-actions', () => ctx.slots.register({
    name: 'conversation.chat.assistant-actions',
    id: 'listen',
    order: 15,
    locale: NS,
    inject: () => actions,
  }, ListenMessageButton))

  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: PACKAGE_NAME,
    locale: NS,
    inject: () => ({
      getLocaleId: () => activeLocale(ctx),
      openShortcuts: actions.openShortcuts,
      // Guided prerequisite installation: open a blank session with the
      // prepared prompt as its unsent draft. Resolved lazily and optionally
      // (like pluginNavigation above) so compositions without the workspace
      // UI keep the settings page working — the page then falls back to a
      // copyable prompt. 'append' keeps any text the user already typed in
      // the reused blank instead of replacing it.
      startGuidedSession: (prompt: string): boolean => {
        try {
          const uiWorkspace = ctx.get('uiWorkspace') as {
            startSession?: (workspaceId: unknown, options: { prompt: string; whenDraftExists: 'append' }) => void
          } | undefined
          if (typeof uiWorkspace?.startSession !== 'function') return false
          uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'append' })
          return true
        } catch {
          return false
        }
      },
      canBrowseDirectories: (): boolean => {
        try {
          const roots = ctx.slots.snapshot?.('factory:directory.browser')
          return Array.isArray(roots) && roots.length > 0
        } catch {
          return false
        }
      },
    }),
  }, SettingsPage))
}
