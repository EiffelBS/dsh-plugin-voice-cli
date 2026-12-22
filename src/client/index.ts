/**
 * Browser entry for dsh-plugin-voice-cli.
 *
 * Registers the microphone action in the composer toolbar and the plugin's
 * configuration page on its bundle detail view. Both mount through DSH slots,
 * so the shell owns layout, theme and lifecycle.
 */
import { PACKAGE_NAME } from '../protocol.ts'
import { en, fr, NS } from './locales.ts'
import { SettingsPage } from './SettingsPage.tsx'
import { VoiceButton } from './VoiceButton.tsx'

export const inject = ['slots', 'locale']

interface ClientContext {
  effect(work: () => (() => void) | void, label?: string): void
  get(name: string): unknown
  locale: {
    register(ns: string, dicts: Record<string, Record<string, string>>): () => void
    getLocale?(): { active: string }
    getSnapshot?(): { active: string }
  }
  slots: {
    inject(key: string, callback: () => () => void): () => void
    register(options: Record<string, unknown>, component: unknown): () => void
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
  ctx.effect(() => ctx.locale.register(NS, { en, fr }), 'voice-cli: locale dictionaries')

  const actions = {
    openSettings: (): boolean => {
      const navigation = ctx.get('pluginNavigation') as { openBundle?: (name: string) => void } | undefined
      if (typeof navigation?.openBundle !== 'function') return false
      navigation.openBundle(PACKAGE_NAME)
      return true
    },
  }

  ctx.slots.inject('conversation.input.activity', () => ctx.slots.register({
    name: 'conversation.input.activity',
    locale: NS,
    inject: () => actions,
  }, VoiceButton))

  ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
    name: 'plugins.bundle.config',
    key: PACKAGE_NAME,
    locale: NS,
    inject: () => ({ getLocaleId: () => activeLocale(ctx) }),
  }, SettingsPage))
}
