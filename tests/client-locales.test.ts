import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { de, en, es, fr, ja, pt, ru, zh } from '../src/client/locales.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const locales = { en, fr, de, es, ja, pt, ru, zh }
const localeIds = ['en', 'fr', 'de', 'es', 'ja', 'pt', 'ru', 'zh'] as const
const releaseUrl = 'https://github.com/0xShug0/audio.cpp/releases/latest'

function readUtf8(path: string): string {
  const raw = readFileSync(path)
  expect(raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf).toBe(false)
  const text = new TextDecoder('utf-8', { fatal: true }).decode(raw)
  expect(text).not.toContain('\uFFFD')
  return text
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()
}

describe('DSH interface locale coverage', () => {
  it('provides every English message key in all eight DSH languages', () => {
    const englishKeys = Object.keys(en).sort()
    expect(englishKeys).toHaveLength(301)
    for (const locale of localeIds) {
      const messages = locales[locale] as Record<string, string>
      expect(Object.keys(messages).sort(), locale).toEqual(englishKeys)
      for (const key of englishKeys) {
        expect(messages[key]?.trim(), `${locale}:${key}`).not.toBe('')
        expect(placeholders(messages[key] ?? ''), `${locale}:${key}`).toEqual(placeholders(en[key as keyof typeof en]))
      }
    }
  })

  it('explains the audio.cpp prerequisite in every DSH language', () => {
    for (const locale of localeIds) {
      const messages = locales[locale] as Record<string, string>
      expect(messages['install.title'], locale).toContain('audio.cpp')
      expect(messages['install.body'], locale).toContain('audio.cpp')
      expect(messages['install.windows'], locale).not.toBe('')
      expect(messages['install.macos'], locale).not.toBe('')
      expect(messages['install.linux'], locale).not.toBe('')
      expect(messages['install.pickHeading'], locale).not.toBe('')
      expect(messages['install.exampleWindows'], locale).not.toBe('')
      expect(messages['install.exampleWindowsCuda'], locale).not.toBe('')
      expect(messages['install.exampleMacApple'], locale).not.toBe('')
      expect(messages['install.exampleMacIntel'], locale).not.toBe('')
      expect(messages['install.exampleLinux'], locale).not.toBe('')
      expect(messages['install.hint'], locale).toContain('bin')
      expect(messages['install.hint'], locale).toContain('lib')
      expect(messages['install.hint'], locale).toContain('CUDA')
    }
    expect(en['install.title']).toContain('install audio.cpp')
    expect(fr['install.windows']).toBe('Télécharger pour Windows')
    expect(de['install.windows']).toBe('Für Windows herunterladen')
    expect(es['install.windows']).toBe('Descargar para Windows')
    expect(pt['install.windows']).toBe('Baixar para Windows')
    expect(ru['install.windows']).toBe('Скачать для Windows')
    expect(ja['install.windows']).toBe('Windows 版をダウンロード')
    expect(zh['install.windows']).toBe('下载 Windows 版')
    for (const locale of localeIds) {
      const messages = locales[locale] as Record<string, string>
      expect(messages['settings.shortcutAction'], locale).not.toBe('')
      expect(messages['settings.shortcutUnavailable'], locale).not.toBe('')
      expect(messages['settings.shortcutHint'], locale).toContain('DSH')
    }
  })

  it('declares localized metadata and validates the simplified detail presentation for every language', () => {
    for (const locale of localeIds) {
      const metadata = JSON.parse(readUtf8(resolve(root, 'locale', `${locale}.json`))) as {
        meta: { title: string; description: string; detail: string }
      }
      expect(metadata.meta.title, locale).toBe('Voice CLI')
      expect(metadata.meta.description, locale).toContain('audio.cpp')
      expect(metadata.meta.detail, locale).toBe(locale === 'en' ? 'docs/DETAIL.md' : `docs/DETAIL.${locale}.md`)
      expect(existsSync(resolve(root, metadata.meta.detail)), locale).toBe(true)
      const detail = readUtf8(resolve(root, metadata.meta.detail)).trim().split(/\r?\n/)
      const detailText = detail.join('\n')
      expect(detail[0], locale).toBe('# Voice CLI')
      expect(detail.length, locale).toBeGreaterThan(10)
      expect(detailText, locale).toContain(releaseUrl)
      expect(detailText, locale).not.toContain('preview.svg')
      expect(detail.filter(line => line.startsWith('## ')), locale).toHaveLength(5)
    }
  })
})
