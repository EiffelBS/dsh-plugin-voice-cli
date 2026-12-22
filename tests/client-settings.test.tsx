// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelView, VoiceCliStatus } from '../src/protocol.ts'
import { en } from '../src/client/locales.ts'

const apiMocks = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  saveSettings: vi.fn(),
  startDownload: vi.fn(),
  cancelDownload: vi.fn(),
}))

vi.mock('../src/client/api.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/client/api.ts')>()
  return {
    ...actual,
    fetchStatus: apiMocks.fetchStatus,
    saveSettings: apiMocks.saveSettings,
    startDownload: apiMocks.startDownload,
    cancelDownload: apiMocks.cancelDownload,
  }
})

import { ApiFailure } from '../src/client/api.ts'
import { SettingsPage, type SettingsPageProps } from '../src/client/SettingsPage.tsx'
import type { Translate } from '../src/client/VoiceButton.tsx'

const t: Translate = (key, params) => {
  let value: string = (en as Record<string, string>)[key] ?? key
  if (params !== undefined) {
    for (const [name, replacement] of Object.entries(params)) value = value.replaceAll(`{${name}}`, String(replacement))
  }
  return value
}

const qwen: ModelView = {
  id: 'qwen3_asr_0_6b_q8_0', family: 'qwen3_asr', familyName: 'Qwen3-ASR', label: 'Qwen3-ASR 0.6B Q8_0 GGUF',
  precision: 'q8_0', sizeBytes: 1_151_272_416, languages: ['zh', 'en', 'fr'], acceptsLanguage: true, status: 'supported',
}
const parakeet: ModelView = {
  id: 'parakeet_tdt_q8_0', family: 'parakeet_tdt', familyName: 'Parakeet-TDT', label: 'Parakeet-TDT 0.6B v3 Q8_0 GGUF',
  precision: 'q8_0', sizeBytes: 915_735_760, languages: ['en', 'fr', 'de'], acceptsLanguage: false, status: 'community',
}
const beta: ModelView = {
  id: 'beta_q8', family: 'beta_asr', familyName: 'Beta ASR', label: 'Beta ASR Q8', precision: 'q8_0',
  sizeBytes: null, languages: ['en'], acceptsLanguage: false, status: 'supported',
}

function status(overrides: Partial<VoiceCliStatus> = {}): VoiceCliStatus {
  return {
    settings: {
      cliPath: 'E:/tools/audio/audiocpp_cli.exe', modelsRoot: 'E:/models', model: '', backend: 'auto', language: 'fr',
      pythonPath: '', modelManagerPath: '',
    },
    editable: true,
    maxDurationSeconds: 120,
    cli: { state: 'ready', version: '0.9.7', backends: ['cpu', 'cuda'] },
    catalog: { state: 'ready' },
    modelId: parakeet.id,
    autoModel: true,
    models: [parakeet, qwen],
    languages: parakeet.languages,
    backends: [
      { id: 'cuda', label: 'CUDA', deviceName: 'CUDA0 (NVIDIA GeForce RTX 4090)' },
      { id: 'cpu', label: 'CPU', deviceName: 'CPU (AMD Ryzen 9 7950X)' },
    ],
    activeBackend: { id: 'cuda', label: 'CUDA', deviceName: 'CUDA0 (NVIDIA GeForce RTX 4090)' },
    manager: { state: 'ready', pythonVersion: '3.13.15' },
    downloads: [beta],
    download: { state: 'idle' },
    ready: true,
    setupIssue: 'none',
    ...overrides,
  }
}

function renderPage(overrides: Partial<SettingsPageProps> = {}) {
  return render(<SettingsPage t={t} view="page" getLocaleId={() => 'en'} {...overrides} />)
}

beforeEach(() => {
  apiMocks.fetchStatus.mockReset().mockResolvedValue(status())
  apiMocks.saveSettings.mockReset().mockResolvedValue(undefined)
  apiMocks.startDownload.mockReset().mockResolvedValue(undefined)
  apiMocks.cancelDownload.mockReset().mockResolvedValue(true)
})

afterEach(() => {
  cleanup()
})

describe('SettingsPage', () => {
  it('shows the audio.cpp installation guide with latest-release links for every platform', async () => {
    renderPage()
    await screen.findByText(en['settings.ready'])
    const guide = screen.getByRole('region', { name: en['install.title'] })
    expect(within(guide).getByText(en['install.title'])).toBeTruthy()
    expect(within(guide).getByText(en['install.body'])).toBeTruthy()
    expect(within(guide).getByText(en['install.hint'])).toBeTruthy()
    const links = within(guide).getAllByRole('link') as HTMLAnchorElement[]
    expect(links.map(link => link.textContent?.replace('↗', '').trim())).toEqual([
      en['install.windows'],
      en['install.macos'],
      en['install.linux'],
    ])
    for (const link of links) {
      expect(link.href).toBe('https://github.com/0xShug0/audio.cpp/releases/latest')
      expect(link.target).toBe('_blank')
      expect(link.rel).toBe('noopener noreferrer')
    }
  })

  it('opens DSH keyboard shortcuts from the settings card and reports when it cannot', async () => {
    const openShortcuts = vi.fn<() => boolean>(() => true)
    renderPage({ openShortcuts })
    await screen.findByText(en['settings.ready'])
    const action = screen.getByRole('button', { name: en['settings.shortcutAction'] })
    expect(screen.getByText(en['settings.shortcutHint'])).toBeTruthy()
    fireEvent.click(action)
    expect(openShortcuts).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(en['settings.shortcutUnavailable'])).toBeNull()

    openShortcuts.mockReturnValueOnce(false)
    fireEvent.click(action)
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText(en['settings.shortcutUnavailable'])).toBeTruthy()

    fireEvent.click(action)
    await waitFor(() => expect(screen.queryByText(en['settings.shortcutUnavailable'])).toBeNull())
  })

  it('omits the shortcut action when DSH does not inject it', async () => {
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.queryByRole('button', { name: en['settings.shortcutAction'] })).toBeNull()
    expect(screen.getByText(en['settings.shortcutHint'])).toBeTruthy()
  })

  it('renders the configured values, automatic model, backend, and no-language note', async () => {
    renderPage()
    const cli = await screen.findByLabelText(en['settings.cliLabel']) as HTMLInputElement
    expect(cli.value).toBe('E:/tools/audio/audiocpp_cli.exe')
    expect((screen.getByLabelText(en['settings.modelsRootLabel']) as HTMLInputElement).value).toBe('E:/models')
    expect(screen.getByText(`Found audio.cpp 0.9.7.`)).toBeTruthy()
    expect(screen.getByText(en['settings.ready'])).toBeTruthy()
    expect(screen.getByText('Currently using Parakeet-TDT 0.6B v3 Q8_0 GGUF.')).toBeTruthy()
    expect(screen.getByText('Currently using CUDA (CUDA0 (NVIDIA GeForce RTX 4090)).')).toBeTruthy()
    expect((screen.getByLabelText(en['settings.languageLabel']) as HTMLSelectElement).disabled).toBe(true)
    expect(screen.getByText(en['settings.languageAutomaticOnly'])).toBeTruthy()
    const save = screen.getByRole('button', { name: en['settings.save'] }) as HTMLButtonElement
    expect(save.disabled).toBe(true)
  })

  it('enables languages for a model that accepts them and saves the model choice', async () => {
    const saved = status({
      settings: { ...status().settings, model: qwen.id },
      modelId: qwen.id,
      autoModel: false,
      languages: qwen.languages,
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    const modelSelect = await screen.findByLabelText(en['settings.modelLabel']) as HTMLSelectElement
    fireEvent.change(modelSelect, { target: { value: qwen.id } })
    expect(modelSelect.value).toBe(qwen.id)
    const languageSelect = screen.getByLabelText(en['settings.languageLabel']) as HTMLSelectElement
    expect(languageSelect.disabled).toBe(false)
    expect(languageSelect.value).toBe('fr')
    expect(new Set([...languageSelect.options].map(option => option.value))).toEqual(new Set(['auto', 'en', 'fr', 'zh']))
    const save = screen.getByRole('button', { name: en['settings.save'] }) as HTMLButtonElement
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ model: qwen.id }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('explains blocked saves and maps save failures to readable feedback', async () => {
    apiMocks.saveSettings.mockRejectedValue(new Error('unexpected failure'))
    renderPage()
    const cli = await screen.findByLabelText(en['settings.cliLabel']) as HTMLInputElement
    fireEvent.change(cli, { target: { value: 'D:/new/audiocpp_cli.exe' } })
    fireEvent.click(screen.getByRole('button', { name: en['settings.save'] }))
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'D:/new/audiocpp_cli.exe' }))
    await waitFor(() => expect(screen.getByText(en['settings.saveFailed'])).toBeTruthy())
  })

  it('clears an explicit model that is no longer installed and asks to save', async () => {
    const stale = status({
      settings: { ...status().settings, model: 'gone_q8' },
      modelId: '',
      autoModel: false,
      languages: [],
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(stale).mockResolvedValueOnce(status())
    renderPage()
    const modelSelect = await screen.findByLabelText(en['settings.modelLabel']) as HTMLSelectElement
    expect(modelSelect.value).toBe('')
    expect(screen.getByText(en['settings.modelExplicitMissing'])).toBeTruthy()
    const save = screen.getByRole('button', { name: en['settings.save'] }) as HTMLButtonElement
    expect(save.disabled).toBe(false)
    fireEvent.click(save)
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ model: '' }))
  })

  it('starts a listed download, shows progress, and selects the finished model', async () => {
    const running = status({ download: { state: 'running', packageId: beta.id, label: beta.label, downloadedBytes: 40, totalBytes: 100, percent: 40 } })
    const done = status({
      models: [parakeet, beta, qwen],
      downloads: [],
      download: { state: 'done', packageId: beta.id, label: beta.label, percent: 100 },
    })
    let calls = 0
    apiMocks.fetchStatus.mockReset().mockImplementation(async () => {
      calls += 1
      if (calls === 1) return status()
      return calls === 2 ? running : done
    })
    renderPage()
    const downloadSelect = await screen.findByLabelText(en['settings.downloadLabel']) as HTMLSelectElement
    expect(downloadSelect.value).toBe(beta.id)
    fireEvent.click(screen.getByRole('button', { name: en['settings.downloadButton'] }))
    await waitFor(() => expect(apiMocks.startDownload).toHaveBeenCalledWith(beta.id))
    const progress = await screen.findByRole('progressbar', {}, { timeout: 3000 })
    expect(progress.getAttribute('aria-valuenow')).toBe('40')
    expect(screen.getByRole('button', { name: en['settings.downloadCancel'] })).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Beta ASR Q8 is ready. Save settings to use it.')).toBeTruthy(), { timeout: 4000 })
    const modelSelect = screen.getByLabelText(en['settings.modelLabel']) as HTMLSelectElement
    expect(modelSelect.value).toBe(beta.id)
  })

  it('cancels an active download from its progress row', async () => {
    const running = status({
      download: { state: 'running', packageId: beta.id, label: beta.label, downloadedBytes: 20, totalBytes: 100, percent: 20 },
    })
    const cancelled = status({ download: { state: 'cancelled', packageId: beta.id, label: beta.label } })
    let calls = 0
    apiMocks.fetchStatus.mockReset().mockImplementation(async () => {
      calls += 1
      return calls === 1 ? running : cancelled
    })
    renderPage()
    const cancel = await screen.findByRole('button', { name: en['settings.downloadCancel'] })
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('20')
    fireEvent.click(cancel)
    await waitFor(() => expect(apiMocks.cancelDownload).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getByText(en['settings.downloadCancelled'])).toBeTruthy())
  })

  it('explains unavailable downloads and keeps the download button disabled', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      manager: { state: 'unavailable', reason: 'python-missing' },
    }))
    renderPage()
    await screen.findByLabelText(en['settings.downloadLabel'])
    expect(screen.getByText(en['settings.downloadUnavailablePython'])).toBeTruthy()
    const button = screen.getByRole('button', { name: en['settings.downloadButton'] }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })

  it('retries after a status load failure and keeps read-only profiles non-editable', async () => {
    apiMocks.fetchStatus.mockReset()
      .mockRejectedValueOnce(new ApiFailure('network'))
      .mockResolvedValueOnce(status({ editable: false }))
    renderPage()
    expect(await screen.findByText(en['settings.loadError'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['settings.retry'] }))
    const cli = await screen.findByLabelText(en['settings.cliLabel']) as HTMLInputElement
    expect(cli.disabled).toBe(true)
    expect(screen.getByText(en['settings.readOnly'])).toBeTruthy()
    expect((screen.getByRole('button', { name: en['settings.save'] }) as HTMLButtonElement).disabled).toBe(true)
  })
})
