// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelView, PickerListing, VoiceCliStatus } from '../src/protocol.ts'
import { en } from '../src/client/locales.ts'

const apiMocks = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  saveSettings: vi.fn(),
  startDownload: vi.fn(),
  cancelDownload: vi.fn(),
  removeModel: vi.fn(),
  listPickerFiles: vi.fn(),
  pickProgramFile: vi.fn(),
  detectCli: vi.fn(),
}))

vi.mock('../src/client/api.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/client/api.ts')>()
  return {
    ...actual,
    fetchStatus: apiMocks.fetchStatus,
    saveSettings: apiMocks.saveSettings,
    startDownload: apiMocks.startDownload,
    cancelDownload: apiMocks.cancelDownload,
    removeModel: apiMocks.removeModel,
    listPickerFiles: apiMocks.listPickerFiles,
    pickProgramFile: apiMocks.pickProgramFile,
    detectCli: apiMocks.detectCli,
  }
})

import { ApiFailure } from '../src/client/api.ts'
import { SettingsPage, formatByteSize, type SettingsPageProps } from '../src/client/SettingsPage.tsx'
import type { DirectoryPickerOwnerProps } from '../src/client/SettingsPage.tsx'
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
voices: [], defaultVoice: '',
}
const parakeet: ModelView = {
  id: 'parakeet_tdt_q8_0', family: 'parakeet_tdt', familyName: 'Parakeet-TDT', label: 'Parakeet-TDT 0.6B v3 Q8_0 GGUF',
  precision: 'q8_0', sizeBytes: 915_735_760, languages: ['en', 'fr', 'de'], acceptsLanguage: false, status: 'community',
voices: [], defaultVoice: '',
}
const beta: ModelView = {
  id: 'beta_q8', family: 'beta_asr', familyName: 'Beta ASR', label: 'Beta ASR Q8', precision: 'q8_0',
  sizeBytes: 2_000_000_000, languages: ['en'], acceptsLanguage: false, status: 'supported',
voices: [], defaultVoice: '',
}

function status(overrides: Partial<VoiceCliStatus> = {}): VoiceCliStatus {
  return {
    pluginVersion: '0.1.1',
    settings: {
      cliPath: 'E:/tools/audio/audiocpp_cli.exe', modelsRoot: 'E:/models', model: '', backend: 'auto', language: 'fr',
      pythonPath: '', modelManagerPath: '', maxDurationSeconds: '120', persistentServer: 'off', idleUnloadMs: '0', dictationMode: 'toggle', silenceStopSeconds: '0',
    ttsModel: '', ttsVoice: '', ttsLanguage: 'auto', autoReadAfterInsert: 'off', autoReadAssistantReplies: 'off',
    },
    editable: true,
    maxDurationSeconds: 120,
    silenceStopSeconds: 0,
    vadModelId: '',
    vadDownloads: [],
    server: { state: 'off' },
    cli: { state: 'ready', version: '0.9.7', backends: ['cpu', 'cuda'] },
    catalog: { state: 'ready' },
    modelId: parakeet.id,
    autoModel: true,
    ttsModelId: '',
    ttsAutoModel: true,
    ttsModels: [],
    ttsDownloads: [],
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
    modelsRootFreeBytes: 5_000_000_000,
    modelsRootResolved: 'E:/models',
    ready: true,
    setupIssue: 'none',
    ...overrides,
  }
}

function renderPage(overrides: Partial<SettingsPageProps> = {}) {
  return render(<SettingsPage t={t} view="page" getLocaleId={() => 'en'} {...overrides} />)
}

function pickerListing(
  path: string,
  entries: PickerListing['entries'],
  overrides: Partial<PickerListing> = {},
): PickerListing {
  return {
    path,
    parent: 'E:/tools',
    home: 'C:/Users/User',
    roots: [{ name: 'E:\\', path: 'E:\\' }, { name: 'C:\\', path: 'C:\\' }],
    entries,
    truncated: false,
    ...overrides,
  }
}

beforeEach(() => {
  apiMocks.fetchStatus.mockReset().mockResolvedValue(status())
  apiMocks.saveSettings.mockReset().mockResolvedValue(undefined)
  apiMocks.startDownload.mockReset().mockResolvedValue(undefined)
  apiMocks.cancelDownload.mockReset().mockResolvedValue(true)
  apiMocks.removeModel.mockReset().mockResolvedValue(1_151_272_416)
  apiMocks.listPickerFiles.mockReset()
  apiMocks.pickProgramFile.mockReset().mockResolvedValue({ outcome: 'unavailable' })
  apiMocks.detectCli.mockReset().mockResolvedValue({ outcome: 'not-found' })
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
    expect(within(guide).getByText(en['install.pickHeading'])).toBeTruthy()
    expect(within(guide).getByText('audio-v…-bin-windows-x64-cpu-portable.zip')).toBeTruthy()
    expect(within(guide).getByText('audio-v…-bin-windows-x64-cuda12.4.zip')).toBeTruthy()
    expect(within(guide).getByText('audio-v…-cudart-windows-x64-cuda12.4.zip')).toBeTruthy()
    expect(within(guide).getByText('audio-v…-bin-macos-arm64-metal.tar.gz')).toBeTruthy()
    expect(within(guide).getByText('audio-v…-bin-macos-x64-cpu.tar.gz')).toBeTruthy()
    expect(within(guide).getByText('audio-v…-bin-ubuntu-x64-cpu-portable.tar.gz')).toBeTruthy()
    const links = within(guide).getAllByRole('link') as HTMLAnchorElement[]
    expect(links.map(link => link.textContent?.replace('↗', '').trim())).toEqual([
      en['install.windows'],
      en['install.macos'],
      en['install.linux'],
      `${en['credits.poweredBy']}audio.cpp${en['credits.createdBy']} @0xShug0`,
    ])
    for (const link of links.slice(0, 3)) {
      expect(link.href).toBe('https://github.com/0xShug0/audio.cpp/releases/latest')
      expect(link.target).toBe('_blank')
      expect(link.rel).toBe('noopener noreferrer')
    }
    const repoLink = links[3]!
    expect(repoLink.href).toBe('https://github.com/0xShug0/audio.cpp')
    expect(repoLink.querySelector('img')?.getAttribute('src')).toContain('github.com/0xShug0.png')
    const starLink = screen.getByRole('link', { name: en['credits.starPlugin'] }) as HTMLAnchorElement
    expect(starLink.href).toBe('https://github.com/EiffelBS/dsh-plugin-voice-cli')
    expect(starLink.target).toBe('_blank')
    expect(starLink.rel).toBe('noopener noreferrer')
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

  it('browses to the models folder through DSH directory picking', async () => {
    const renderFactorySlot = vi.fn((_name: 'directory.browser', owner: DirectoryPickerOwnerProps) => (
      <div data-testid="directory-picker" data-busy={String(owner.busy)} />
    ))
    const saved = status({ settings: { ...status().settings, modelsRoot: 'D:/Speech Models' } })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage({ renderFactorySlot, canBrowseDirectories: () => true })
    await screen.findByText(en['settings.ready'])
    const browseButtons = screen.getAllByRole('button', { name: en['settings.browseFolder'] })
    expect(browseButtons).toHaveLength(1)
    fireEvent.click(browseButtons[0])
    expect(await screen.findByTestId('directory-picker')).toBeTruthy()
    expect(renderFactorySlot).toHaveBeenCalledWith('directory.browser', expect.objectContaining({ open: true, busy: false }), { fallback: null })
    const modelsPicker = renderFactorySlot.mock.calls.at(-1)?.[1] as DirectoryPickerOwnerProps
    act(() => { modelsPicker.onPicked('D:/Speech Models') })
    expect((screen.getByLabelText(en['settings.modelsRootLabel']) as HTMLInputElement).value).toBe('D:/Speech Models')
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ modelsRoot: 'D:/Speech Models' }))
    expect(screen.queryByTestId('directory-picker')).toBeNull()

    fireEvent.click(browseButtons[0])
    const picker = renderFactorySlot.mock.calls.at(-1)?.[1] as DirectoryPickerOwnerProps
    act(() => { picker.onError('chooser unavailable') })
    expect(await screen.findByText(en['settings.browseCliFailed'])).toBeTruthy()
    expect(screen.queryByTestId('directory-picker')).toBeNull()
  })

  it('selects the audio.cpp executable file in the program chooser', async () => {
    apiMocks.listPickerFiles
      .mockResolvedValueOnce(pickerListing('E:/tools/audio', [
        { name: 'bin', path: 'E:/tools/audio/bin', kind: 'directory' },
        { name: 'audiocpp_cli.exe', path: 'E:/tools/audio/audiocpp_cli.exe', kind: 'file' },
      ]))
      .mockResolvedValueOnce(pickerListing('E:/tools/audio/bin', [
        { name: 'audiocpp_cli.exe', path: 'E:/tools/audio/bin/audiocpp_cli.exe', kind: 'file' },
      ], { parent: 'E:/tools/audio' }))
    const saved = status({ settings: { ...status().settings, cliPath: 'E:/tools/audio/bin/audiocpp_cli.exe' } })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: en['settings.chooseProgram'] }))
    const dialog = await screen.findByRole('dialog', { name: en['filePicker.title'] })
    expect(apiMocks.listPickerFiles).toHaveBeenCalledWith('E:/tools/audio/audiocpp_cli.exe')
    const choose = within(dialog).getByRole('button', { name: en['filePicker.choose'] }) as HTMLButtonElement
    expect(choose.disabled).toBe(true)

    fireEvent.click(await within(dialog).findByRole('button', { name: 'bin' }))
    await waitFor(() => expect(apiMocks.listPickerFiles).toHaveBeenLastCalledWith('E:/tools/audio/bin'))
    const file = await within(dialog).findByRole('button', { name: 'audiocpp_cli.exe' })
    fireEvent.click(file)
    expect(file.getAttribute('aria-pressed')).toBe('true')
    expect(choose.disabled).toBe(false)
    fireEvent.click(choose)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: en['filePicker.title'] })).toBeNull())
    expect((screen.getByLabelText(en['settings.cliLabel']) as HTMLInputElement).value).toBe('E:/tools/audio/bin/audiocpp_cli.exe')
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'E:/tools/audio/bin/audiocpp_cli.exe' }))
  })

  it('uses the native system file dialog first and fills the picked executable', async () => {
    apiMocks.pickProgramFile.mockResolvedValueOnce({ outcome: 'picked', path: 'E:/native/audiocpp_cli.exe' })
    const saved = status({ settings: { ...status().settings, cliPath: 'E:/native/audiocpp_cli.exe' } })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: en['settings.chooseProgram'] }))
    expect(apiMocks.pickProgramFile).toHaveBeenCalledWith('E:/tools/audio/audiocpp_cli.exe', en['filePicker.title'])
    await waitFor(() => expect((screen.getByLabelText(en['settings.cliLabel']) as HTMLInputElement).value).toBe('E:/native/audiocpp_cli.exe'))
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'E:/native/audiocpp_cli.exe' }))
    expect(screen.queryByRole('dialog', { name: en['filePicker.title'] })).toBeNull()
    expect(apiMocks.listPickerFiles).not.toHaveBeenCalled()
  })

  it('leaves the field unchanged when the native file dialog is cancelled', async () => {
    apiMocks.pickProgramFile.mockResolvedValueOnce({ outcome: 'cancelled' })
    renderPage()
    await screen.findByText(en['settings.ready'])
    const choose = screen.getByRole('button', { name: en['settings.chooseProgram'] }) as HTMLButtonElement
    fireEvent.click(choose)
    expect(apiMocks.pickProgramFile).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(choose.disabled).toBe(false))
    expect((screen.getByLabelText(en['settings.cliLabel']) as HTMLInputElement).value).toBe('E:/tools/audio/audiocpp_cli.exe')
    expect(screen.queryByRole('dialog', { name: en['filePicker.title'] })).toBeNull()
    expect(apiMocks.listPickerFiles).not.toHaveBeenCalled()
  })

  it('shows a localized load error in the program chooser and retries', async () => {
    apiMocks.listPickerFiles
      .mockRejectedValueOnce(new ApiFailure('network'))
      .mockResolvedValueOnce(pickerListing('C:/Users/User', [], { parent: null }))
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: en['settings.chooseProgram'] }))
    const dialog = await screen.findByRole('dialog', { name: en['filePicker.title'] })
    expect(await within(dialog).findByText(en['filePicker.loadError'])).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: en['settings.retry'] }))
    expect(await within(dialog).findByText(en['filePicker.empty'])).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog', { name: en['filePicker.title'] })).toBeNull())
  })

  it('pastes paths from the clipboard and falls back to manual paste when reading is denied', async () => {
    const readText = vi.fn().mockResolvedValue('  "E:\\tools\\audio.cpp\\audiocpp_cli.exe"  ')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText } })
    try {
      const saved = status({ settings: { ...status().settings, cliPath: 'E:\\tools\\audio.cpp\\audiocpp_cli.exe' } })
      apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved).mockResolvedValue(status())
      renderPage()
      await screen.findByText(en['settings.ready'])
      fireEvent.click(screen.getByRole('button', { name: `${en['settings.pastePath']} : ${en['settings.cliLabel']}` }))
      await waitFor(() => expect((screen.getByLabelText(en['settings.cliLabel']) as HTMLInputElement).value).toBe('E:\\tools\\audio.cpp\\audiocpp_cli.exe'))
      await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'E:\\tools\\audio.cpp\\audiocpp_cli.exe' }))
      expect(readText).toHaveBeenCalledTimes(1)

      readText.mockRejectedValueOnce(new Error('denied'))
      fireEvent.click(screen.getByRole('button', { name: `${en['settings.pastePath']} : ${en['settings.modelsRootLabel']}` }))
      expect(await screen.findByRole('alert')).toBeTruthy()
      expect(screen.getByText(en['settings.pasteFailed'])).toBeTruthy()
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('omits folder browsing when DSH has no directory picker', async () => {
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.queryByRole('button', { name: en['settings.browseFolder'] })).toBeNull()
    expect(screen.getByRole('button', { name: en['settings.chooseProgram'] })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: new RegExp(en['settings.pastePath']) })).toHaveLength(2)
  })

  it('fills the program field from automatic detection while the saved path is empty', async () => {
    const saved = status({ settings: { ...status().settings, cliPath: 'E:/found/audiocpp_cli.exe' } })
    const detected = status({
      settings: { ...status().settings, cliPath: '' },
      cli: { state: 'not-configured' },
      detectedCli: { path: 'E:/found/audiocpp_cli.exe', version: '0.9.9' },
      ready: false,
      setupIssue: 'cli',
      backends: [],
      activeBackend: null,
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(detected).mockResolvedValueOnce(saved)
    renderPage()
    const cli = await screen.findByLabelText(en['settings.cliLabel']) as HTMLInputElement
    await waitFor(() => expect(cli.value).toBe('E:/found/audiocpp_cli.exe'))
    expect(screen.getByText('Found audio.cpp 0.9.9.')).toBeTruthy()
    expect(screen.queryByText(en['settings.cliNotConfigured'])).toBeNull()
    // No Save button: the offered detectable path is applied automatically.
    expect(screen.queryByRole('button', { name: en['settings.save'] })).toBeNull()
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'E:/found/audiocpp_cli.exe' }), { timeout: 3000 })
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('fills the program field when Detect automatically finds a program', async () => {
    apiMocks.detectCli.mockResolvedValueOnce({ outcome: 'found', path: 'D:/auto/audiocpp_cli.exe', version: '1.0.0' })
    const saved = status({ settings: { ...status().settings, cliPath: 'D:/auto/audiocpp_cli.exe' } })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: en['settings.cliDetect'] }))
    await waitFor(() => expect(apiMocks.detectCli).toHaveBeenCalledTimes(1))
    await waitFor(() => expect((screen.getByLabelText(en['settings.cliLabel']) as HTMLInputElement).value).toBe('D:/auto/audiocpp_cli.exe'))
    expect(screen.getByText('Found audio.cpp 1.0.0.')).toBeTruthy()
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'D:/auto/audiocpp_cli.exe' }))
  })

  it('leaves the program field unchanged when no program is detected', async () => {
    apiMocks.detectCli.mockResolvedValueOnce({ outcome: 'not-found' })
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: en['settings.cliDetect'] }))
    expect(await screen.findByText(en['settings.cliDetectNotFound'])).toBeTruthy()
    expect((screen.getByLabelText(en['settings.cliLabel']) as HTMLInputElement).value).toBe('E:/tools/audio/audiocpp_cli.exe')
  })

  it('explains when the automatic program search fails to run', async () => {
    apiMocks.detectCli.mockRejectedValueOnce(new ApiFailure('network'))
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: en['settings.cliDetect'] }))
    expect(await screen.findByText(en['settings.cliDetectFailed'])).toBeTruthy()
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
    // Automatic saving: no Save button, and nothing pending at first load.
    expect(screen.queryByRole('button', { name: en['settings.save'] })).toBeNull()
    expect(screen.queryByText(en['settings.saving'])).toBeNull()
    expect(screen.queryByText(en['settings.saved'])).toBeNull()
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
    // The selector saves at once, with no button to click.
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ model: qwen.id }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('saves the advanced maximum recording length', async () => {
    const saved = status({
      settings: { ...status().settings, maxDurationSeconds: '600' },
      maxDurationSeconds: 600,
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    const select = screen.getByLabelText(en['settings.maxDurationLabel']) as HTMLSelectElement
    expect(select.value).toBe('120')
    expect([...select.options].map(option => option.value)).toEqual(['120', '300', '600'])
    expect(screen.getByText(en['settings.maxDurationHelp'])).toBeTruthy()
    fireEvent.change(select, { target: { value: '600' } })
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ maxDurationSeconds: '600' }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('saves the advanced keep-model-ready choice, off by default', async () => {
    const saved = status({
      settings: { ...status().settings, persistentServer: 'on' },
      server: { state: 'stopped' },
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    const select = screen.getByLabelText(en['settings.persistentServerLabel']) as HTMLSelectElement
    expect(select.value).toBe('off')
    expect([...select.options].map(option => option.value)).toEqual(['off', 'on'])
    expect(screen.getByText(en['settings.persistentServerHelp'])).toBeTruthy()
    fireEvent.change(select, { target: { value: 'on' } })
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ persistentServer: 'on' }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('saves the advanced dictation shortcut mode, toggle by default', async () => {
    const saved = status({
      settings: { ...status().settings, dictationMode: 'push-to-talk' },
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    const select = screen.getByLabelText(en['settings.dictationModeLabel']) as HTMLSelectElement
    expect(select.value).toBe('toggle')
    expect([...select.options].map(option => option.value)).toEqual(['toggle', 'push-to-talk'])
    expect(screen.getByText(en['settings.dictationModeHelp'])).toBeTruthy()
    fireEvent.change(select, { target: { value: 'push-to-talk' } })
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ dictationMode: 'push-to-talk' }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('saves the advanced silence stop, off by default', async () => {
    const saved = status({
      settings: { ...status().settings, silenceStopSeconds: '2' },
      silenceStopSeconds: 2,
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    const select = screen.getByLabelText(en['settings.silenceStopLabel']) as HTMLSelectElement
    expect(select.value).toBe('0')
    expect([...select.options].map(option => option.value)).toEqual(['0', '1', '2', '3', '5'])
    expect(screen.getByText(en['settings.silenceStopHelp'])).toBeTruthy()
    fireEvent.change(select, { target: { value: '2' } })
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ silenceStopSeconds: '2' }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('greys out the silence stop in push-to-talk mode while keeping its value', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, dictationMode: 'push-to-talk', silenceStopSeconds: '2' },
      silenceStopSeconds: 2,
    }))
    renderPage()
    await screen.findByText(en['settings.ready'])
    const select = screen.getByLabelText(en['settings.silenceStopLabel']) as HTMLSelectElement
    expect(select.disabled).toBe(true)
    expect(select.value).toBe('2')
    expect(screen.getByText(en['settings.silenceStopPushToTalkHelp'])).toBeTruthy()
    expect(screen.queryByText(en['settings.silenceStopHelpVadMissing'])).toBeNull()
  })

  it('saves the advanced automatic read-after-insert choice, off by default', async () => {
    const saved = status({
      settings: { ...status().settings, autoReadAfterInsert: 'on' },
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    const select = screen.getByLabelText(en['settings.autoReadAfterInsertLabel']) as HTMLSelectElement
    expect(select.value).toBe('off')
    expect([...select.options].map(option => option.value)).toEqual(['off', 'on'])
    expect(screen.getByText(en['settings.autoReadAfterInsertHelp'])).toBeTruthy()
    fireEvent.change(select, { target: { value: 'on' } })
    // No reading voice is installed in this fixture, so the choice says
    // plainly that nothing will be read aloud yet.
    expect(screen.getByText(en['settings.autoReadAfterInsertHelpNoVoice'])).toBeTruthy()
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ autoReadAfterInsert: 'on' }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('keeps the general automatic-reading note while a reading voice is installed', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, autoReadAfterInsert: 'on' },
      ttsModelId: 'kokoro_82m_q8_0',
    }))
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.getByText(en['settings.autoReadAfterInsertHelp'])).toBeTruthy()
    expect(screen.queryByText(en['settings.autoReadAfterInsertHelpNoVoice'])).toBeNull()
  })

  it('saves the advanced automatic assistant-reply reading choice, off by default', async () => {
    const saved = status({
      settings: { ...status().settings, autoReadAssistantReplies: 'on' },
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    const select = screen.getByLabelText(en['settings.autoReadAssistantRepliesLabel']) as HTMLSelectElement
    expect(select.value).toBe('off')
    expect([...select.options].map(option => option.value)).toEqual(['off', 'on'])
    expect(screen.getByText(en['settings.autoReadAssistantRepliesHelp'])).toBeTruthy()
    fireEvent.change(select, { target: { value: 'on' } })
    // No reading voice is installed in this fixture, so the choice says
    // plainly that nothing will be read aloud yet.
    expect(screen.getByText(en['settings.autoReadAssistantRepliesHelpNoVoice'])).toBeTruthy()
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ autoReadAssistantReplies: 'on' }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('offers the speech-detection download while the silence stop is on without a model', async () => {
    const vad: ModelView = {
      id: 'pulsevad_2_1k_f32', family: 'pulsevad', familyName: 'PulseVAD', label: 'PulseVAD 2.1K GGUF F32',
      precision: 'f32', sizeBytes: 81408, languages: ['language_agnostic'], acceptsLanguage: false, status: 'supported',
    voices: [], defaultVoice: '',
    }
    apiMocks.fetchStatus.mockReset().mockResolvedValue(status({
      settings: { ...status().settings, silenceStopSeconds: '2' },
      silenceStopSeconds: 2,
      vadModelId: '',
      vadDownloads: [vad],
    }))
    apiMocks.startDownload.mockReset().mockResolvedValue({ ok: true })
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.getByText(en['settings.silenceStopHelpVadMissing'])).toBeTruthy()
    const button = screen.getByRole('button', { name: en['settings.silenceStopVadDownloadButton'] })
    fireEvent.click(button)
    await waitFor(() => expect(apiMocks.startDownload).toHaveBeenCalledWith('pulsevad_2_1k_f32'))
  })

  it('says the speech-detection model is ready while the silence stop is on', async () => {
    apiMocks.fetchStatus.mockReset().mockResolvedValue(status({
      settings: { ...status().settings, silenceStopSeconds: '3' },
      silenceStopSeconds: 3,
      vadModelId: 'pulsevad_2_1k_f32',
      vadDownloads: [],
    }))
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.getByText(en['settings.silenceStopHelpVadReady'])).toBeTruthy()
    expect(screen.queryByRole('button', { name: en['settings.silenceStopVadDownloadButton'] })).toBeNull()
  })

  it('says the speech model is ready while the warm server state is ready', async () => {
    apiMocks.fetchStatus.mockReset().mockResolvedValue(status({
      settings: { ...status().settings, persistentServer: 'on' },
      server: { state: 'ready' },
    }))
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.getByLabelText(en['settings.persistentServerLabel'])).toBeTruthy()
    expect(screen.getByText(en['settings.persistentServerReady'])).toBeTruthy()
  })

  it('saves the advanced idle-unload choice, available only while keep-ready is on', async () => {
    const saved = status({
      settings: { ...status().settings, persistentServer: 'on', idleUnloadMs: '60000' },
      server: { state: 'stopped' },
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    await screen.findByText(en['settings.ready'])
    const idleSelect = screen.getByLabelText(en['settings.idleUnloadLabel']) as HTMLSelectElement
    expect(idleSelect.value).toBe('0')
    expect([...idleSelect.options].map(option => option.value)).toEqual(['0', '60000', '300000', '600000', '1800000'])
    // Keep-ready is off at first: the idle choice has nothing to act on.
    expect(idleSelect.disabled).toBe(true)
    expect(screen.getByText(en['settings.idleUnloadHelpOff'])).toBeTruthy()

    const persistentSelect = screen.getByLabelText(en['settings.persistentServerLabel']) as HTMLSelectElement
    fireEvent.change(persistentSelect, { target: { value: 'on' } })
    expect(idleSelect.disabled).toBe(false)
    expect(screen.getByText(en['settings.idleUnloadHelp'])).toBeTruthy()

    fireEvent.change(idleSelect, { target: { value: '60000' } })
    // Both picks land in flight together: the first change starts its save,
    // the second is coalesced into the same serialized pipeline instead of
    // a storm of patches.
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ persistentServer: 'on' }))
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
    expect(apiMocks.saveSettings).toHaveBeenCalledTimes(1)
    expect(idleSelect.value).toBe('60000')
  })

  it('restores the saved path and maps automatic save failures to readable feedback', async () => {
    apiMocks.saveSettings.mockRejectedValue(new Error('unexpected failure'))
    renderPage()
    const cli = await screen.findByLabelText(en['settings.cliLabel']) as HTMLInputElement
    fireEvent.change(cli, { target: { value: 'D:/new/audiocpp_cli.exe' } })
    fireEvent.blur(cli)
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'D:/new/audiocpp_cli.exe' }))
    await waitFor(() => expect(screen.getByText(en['settings.saveFailed'])).toBeTruthy())
    // The failed value is not left on screen pretending to be saved.
    await waitFor(() => expect(cli.value).toBe('E:/tools/audio/audiocpp_cli.exe'))
  })

  it('saves a typed path once on blur, coalescing keystrokes instead of saving mid-word', async () => {
    const saved = status({ settings: { ...status().settings, cliPath: 'D:/typed/audiocpp_cli.exe' } })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    const cli = await screen.findByLabelText(en['settings.cliLabel']) as HTMLInputElement
    fireEvent.change(cli, { target: { value: 'D:/typed/audiocpp' } })
    fireEvent.change(cli, { target: { value: 'D:/typed/audiocpp_cli.exe' } })
    // Still typing: nothing persisted yet, and the pending indicator shows.
    expect(apiMocks.saveSettings).not.toHaveBeenCalled()
    expect(screen.getByText(en['settings.saving'])).toBeTruthy()
    fireEvent.blur(cli)
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledTimes(1))
    expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'D:/typed/audiocpp_cli.exe' })
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
    expect(cli.value).toBe('D:/typed/audiocpp_cli.exe')
  })

  it('saves a typed path after a short pause without waiting for blur', async () => {
    const saved = status({ settings: { ...status().settings, pythonPath: 'D:/tools/python.exe' } })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    renderPage()
    const python = await screen.findByLabelText(en['settings.pythonLabel']) as HTMLInputElement
    fireEvent.change(python, { target: { value: 'D:/tools/python.exe' } })
    expect(apiMocks.saveSettings).not.toHaveBeenCalled()
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ pythonPath: 'D:/tools/python.exe' }), { timeout: 3000 })
    await waitFor(() => expect(screen.getByText(en['settings.saved'])).toBeTruthy())
  })

  it('restores the previous choice when an automatic selector save fails', async () => {
    apiMocks.saveSettings.mockRejectedValue(new Error('unexpected failure'))
    renderPage()
    await screen.findByText(en['settings.ready'])
    const select = screen.getByLabelText(en['settings.persistentServerLabel']) as HTMLSelectElement
    fireEvent.change(select, { target: { value: 'on' } })
    expect(select.value).toBe('on')
    await waitFor(() => expect(screen.getByText(en['settings.saveFailed'])).toBeTruthy())
    await waitFor(() => expect(select.value).toBe('off'))
  })

  it('clears an explicit model that is no longer installed without asking to save', async () => {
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
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ model: '' }), { timeout: 3000 })
  })

  it('starts a listed download, shows progress, and selects the finished model', async () => {
    const running = status({ download: { state: 'running', packageId: beta.id, label: beta.label, downloadedBytes: 40, totalBytes: 100, percent: 40 } })
    const done = status({
      models: [parakeet, beta, qwen],
      downloads: [],
      download: { state: 'done', packageId: beta.id, label: beta.label, percent: 100 },
    })
    const savedDone = status({
      models: [parakeet, beta, qwen],
      downloads: [],
      download: { state: 'done', packageId: beta.id, label: beta.label, percent: 100 },
      settings: { ...status().settings, model: beta.id },
      modelId: beta.id,
      autoModel: false,
    })
    let calls = 0
    apiMocks.fetchStatus.mockReset().mockImplementation(async () => {
      calls += 1
      if (calls === 1) return status()
      if (calls === 2) return running
      return calls === 3 ? done : savedDone
    })
    renderPage()
    const downloadSelect = await screen.findByLabelText(en['settings.downloadLabel']) as HTMLSelectElement
    expect(downloadSelect.value).toBe(beta.id)
    fireEvent.click(screen.getByRole('button', { name: en['settings.downloadButton'] }))
    await waitFor(() => expect(apiMocks.startDownload).toHaveBeenCalledWith(beta.id))
    const progress = await screen.findByRole('progressbar', {}, { timeout: 3000 })
    expect(progress.getAttribute('aria-valuenow')).toBe('40')
    expect(screen.getByRole('button', { name: en['settings.downloadCancel'] })).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Beta ASR Q8 is ready and selected.')).toBeTruthy(), { timeout: 4000 })
    // Finishing the download selects the model through the same automatic
    // save as picking it in the selector.
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ model: beta.id }))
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

  it('opens a guided Python session from the downloads notice when Python is missing', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      manager: { state: 'unavailable', reason: 'python-missing' },
    }))
    const startGuidedSession = vi.fn<(prompt: string) => boolean>(() => true)
    renderPage({ startGuidedSession })
    await screen.findByLabelText(en['settings.downloadLabel'])
    // The direct python.org route stays available beside the guided session.
    const link = screen.getByRole('link', { name: en['settings.downloadPythonLink'] }) as HTMLAnchorElement
    expect(link.href).toBe('https://www.python.org/downloads/')
    // Pin the OS to Windows: the prompt content is OS-adapted (the Linux
    // route names distro packages instead of python.org).
    Object.defineProperty(navigator, 'platform', { configurable: true, value: 'Win32' })
    try {
      fireEvent.click(screen.getByRole('button', { name: en['settings.guidedInstallPython'] }))
      expect(startGuidedSession).toHaveBeenCalledTimes(1)
      const prompt = startGuidedSession.mock.calls[0]?.[0] ?? ''
      expect(prompt).toContain('Help me install Python 3')
      expect(prompt).toContain('--version')
      expect(prompt).toContain('https://www.python.org/downloads/')
      expect(await screen.findByText(en['settings.guidedSessionOpened'])).toBeTruthy()
    } finally {
      delete (navigator as { platform?: string }).platform
    }
    // The prompt travelled as the session draft: no fallback copy is shown.
    expect(screen.queryByLabelText(en['settings.guidedInstallPython'])).toBeNull()
  })

  it('copies the guided prompt for manual pasting when no session opener is injected', async () => {
    const writeText = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      apiMocks.fetchStatus.mockResolvedValue(status({
        manager: { state: 'unavailable', reason: 'python-missing' },
      }))
      renderPage()
      await screen.findByLabelText(en['settings.downloadLabel'])
      fireEvent.click(screen.getByRole('button', { name: en['settings.guidedInstallPython'] }))
      expect(await screen.findByText(en['settings.guidedPromptCopied'])).toBeTruthy()
      expect(writeText).toHaveBeenCalledTimes(1)
      const copied = writeText.mock.calls[0]?.[0] ?? ''
      expect(copied).toContain('Help me install Python 3')
      const box = screen.getByLabelText(en['settings.guidedInstallPython']) as HTMLTextAreaElement
      expect(box.value).toBe(copied)
      expect(box.readOnly).toBe(true)
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('offers a guided audio.cpp session while the program is not configured, and hides it once ready', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, cliPath: '' },
      cli: { state: 'not-configured' },
      ready: false,
      setupIssue: 'cli',
    }))
    const startGuidedSession = vi.fn<(prompt: string) => boolean>(() => true)
    const view = renderPage({ startGuidedSession })
    await screen.findByLabelText(en['settings.cliLabel'])
    expect(screen.getByText(en['settings.cliNotConfigured'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['settings.guidedInstallAudioCpp'] }))
    expect(startGuidedSession).toHaveBeenCalledTimes(1)
    const prompt = startGuidedSession.mock.calls[0]?.[0] ?? ''
    expect(prompt).toContain('Help me install audio.cpp')
    expect(prompt).toContain('https://github.com/0xShug0/audio.cpp/releases/latest')
    expect(prompt).toContain('--version')
    expect(await screen.findByText(en['settings.guidedSessionOpened'])).toBeTruthy()
    view.unmount()

    apiMocks.fetchStatus.mockResolvedValue(status())
    renderPage({ startGuidedSession })
    await screen.findByText(en['settings.ready'])
    expect(screen.queryByRole('button', { name: en['settings.guidedInstallAudioCpp'] })).toBeNull()
    expect(screen.queryByRole('button', { name: en['settings.guidedInstallPython'] })).toBeNull()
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
    expect(screen.queryByRole('button', { name: en['settings.save'] })).toBeNull()
  })

  it('formats byte sizes with a unit a person can decide with', () => {
    expect(formatByteSize(0, 'en')).toBe('0 B')
    expect(formatByteSize(512, 'en')).toBe('512 B')
    expect(formatByteSize(1536, 'en')).toBe('1.5 KiB')
    expect(formatByteSize(1_151_272_416, 'en')).toBe('1.1 GiB')
  })

  it('shows installed sizes, the download size, and the free space', async () => {
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.getByText('1.1 GiB on this computer')).toBeTruthy()
    expect(screen.getByText('873.3 MiB on this computer')).toBeTruthy()
    expect(screen.getByText('This model needs about 1.9 GiB of space.')).toBeTruthy()
    expect(screen.getByText('4.7 GiB is free where models are stored.')).toBeTruthy()
    const downloadSelect = screen.getByLabelText(en['settings.downloadLabel']) as HTMLSelectElement
    expect([...downloadSelect.options][0]?.textContent).toContain('1.9 GiB')
  })

  it('warns and disables the download when the announced size exceeds the free space', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      downloads: [{ ...beta, sizeBytes: 6_000_000_000 }],
      modelsRootFreeBytes: 5_000_000_000,
    }))
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.getByText(
      'Not enough space: this model needs about 5.6 GiB, but only 4.7 GiB is free where models are stored. Remove another model or free up space, then try again.',
    )).toBeTruthy()
    expect((screen.getByRole('button', { name: en['settings.downloadButton'] }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('explains a download the Host refused for lack of space', async () => {
    apiMocks.startDownload.mockRejectedValueOnce(new ApiFailure('insufficient-disk-space'))
    renderPage()
    const downloadSelect = await screen.findByLabelText(en['settings.downloadLabel']) as HTMLSelectElement
    expect(downloadSelect.value).toBe(beta.id)
    fireEvent.click(screen.getByRole('button', { name: en['settings.downloadButton'] }))
    expect(await screen.findByText(
      'Not enough space: this model needs about 1.9 GiB, but only 4.7 GiB is free where models are stored. Remove another model or free up space, then try again.',
    )).toBeTruthy()
  })

  it('removes an installed model after confirmation and reports the freed space', async () => {
    apiMocks.fetchStatus.mockReset()
      .mockResolvedValueOnce(status())
      .mockResolvedValueOnce(status({ models: [parakeet], modelId: parakeet.id }))
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: `${en['settings.removeModel']} : ${qwen.label}` }))
    expect(screen.getByText(
      'Remove Qwen3-ASR 0.6B Q8_0 GGUF? Its files will be deleted from this computer, freeing 1.1 GiB.',
    )).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['settings.removeConfirmButton'] }))
    await waitFor(() => expect(apiMocks.removeModel).toHaveBeenCalledWith(qwen.id))
    expect(await screen.findByText('Qwen3-ASR 0.6B Q8_0 GGUF removed, freeing 1.1 GiB.')).toBeTruthy()
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: `${en['settings.removeModel']} : ${qwen.label}` })).toBeNull()
    })
  })

  it('cancels a pending model removal without calling the Host', async () => {
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: `${en['settings.removeModel']} : ${qwen.label}` }))
    expect(screen.getByRole('button', { name: en['settings.removeConfirmButton'] })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.cancel }))
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: en['settings.removeConfirmButton'] })).toBeNull()
    })
    expect(apiMocks.removeModel).not.toHaveBeenCalled()
  })

  it('keeps the selected model from being removed until Automatic is chosen', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, model: qwen.id },
      modelId: qwen.id,
      autoModel: false,
      languages: qwen.languages,
    }))
    renderPage()
    await screen.findByText(en['settings.ready'])
    expect(screen.getByText(en['settings.modelInUse'])).toBeTruthy()
    expect((screen.getByRole('button', { name: `${en['settings.removeModel']} : ${qwen.label}` }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: `${en['settings.removeModel']} : ${parakeet.label}` }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('explains when the Host refuses removal of the selected model', async () => {
    apiMocks.removeModel.mockRejectedValueOnce(new ApiFailure('model-active'))
    renderPage()
    await screen.findByText(en['settings.ready'])
    fireEvent.click(screen.getByRole('button', { name: `${en['settings.removeModel']} : ${parakeet.label}` }))
    fireEvent.click(screen.getByRole('button', { name: en['settings.removeConfirmButton'] }))
    expect(await screen.findByText(en['settings.modelActiveCannotRemove'])).toBeTruthy()
  })

  it('copies a diagnostic and shows exactly the copied text as a preview', async () => {
    const writeText = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      const { container } = renderPage()
      await screen.findByText(en['settings.ready'])
      expect(container.querySelector('textarea.vc-diagnosticText')).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: en['settings.diagnosticCopy'] }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      const copied = writeText.mock.calls[0]?.[0] ?? ''
      expect(copied).toContain('Plugin version: 0.1.1')
      expect(copied).toContain('audio.cpp program path: E:/tools/audio/audiocpp_cli.exe')
      expect(copied).toContain('Model catalog: found')
      expect(copied).toContain('Models folder: E:/models')
      expect(copied).toContain('Setup problem: none (ready to dictate)')
      const preview = container.querySelector('textarea.vc-diagnosticText') as HTMLTextAreaElement
      expect(preview.value).toBe(copied)
      expect(preview.readOnly).toBe(true)
      expect(await screen.findByText(en['settings.diagnosticCopied'])).toBeTruthy()
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('keeps the diagnostic preview for manual copying when the clipboard is refused', async () => {
    const writeText = vi.fn(async (_text: string) => { throw new Error('denied') })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      const { container } = renderPage()
      await screen.findByText(en['settings.ready'])
      fireEvent.click(screen.getByRole('button', { name: en['settings.diagnosticCopy'] }))
      expect(await screen.findByText(en['settings.diagnosticCopyFailed'])).toBeTruthy()
      await waitFor(() => expect(container.querySelector('textarea.vc-diagnosticText')).toBeTruthy())
      const preview = container.querySelector('textarea.vc-diagnosticText') as HTMLTextAreaElement
      expect(preview.value).toContain('Plugin version: 0.1.1')
      expect(preview.value).toContain('Model catalog: found')
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('warns that unsaved edits are excluded and marks the copied diagnostic stale after saving', async () => {
    const writeText = vi.fn(async (_text: string) => undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const saved = status({
      settings: { ...status().settings, cliPath: 'E:/moved/audiocpp_cli.exe' },
      cli: { state: 'missing' },
      backends: [],
      activeBackend: null,
      ready: false,
      setupIssue: 'cli',
    })
    apiMocks.fetchStatus.mockReset().mockResolvedValueOnce(status()).mockResolvedValueOnce(saved)
    try {
      const { container } = renderPage()
      await screen.findByText(en['settings.ready'])
      fireEvent.click(screen.getByRole('button', { name: en['settings.diagnosticCopy'] }))
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      expect(screen.queryByText(en['settings.diagnosticUnsaved'])).toBeNull()
      expect(screen.queryByText(en['settings.diagnosticStale'])).toBeNull()

      const cli = screen.getByLabelText(en['settings.cliLabel']) as HTMLInputElement
      fireEvent.change(cli, { target: { value: 'E:/moved/audiocpp_cli.exe' } })
      expect(await screen.findByText(en['settings.diagnosticUnsaved'])).toBeTruthy()

      fireEvent.blur(cli)
      await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ cliPath: 'E:/moved/audiocpp_cli.exe' }))
      expect(await screen.findByText(en['settings.diagnosticStale'])).toBeTruthy()
      const preview = container.querySelector('textarea.vc-diagnosticText') as HTMLTextAreaElement
      expect(preview.value).toContain('audio.cpp program path: E:/tools/audio/audiocpp_cli.exe')
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('offers the diagnostic from the banner when setup is incomplete and moves focus to its button', async () => {
    apiMocks.fetchStatus.mockReset().mockResolvedValue(status({
      cli: { state: 'missing' },
      backends: [],
      activeBackend: null,
      ready: false,
      setupIssue: 'cli',
    }))
    renderPage()
    await screen.findByText(en['settings.notReady'])
    fireEvent.click(screen.getByRole('button', { name: en['settings.diagnosticBannerHint'] }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: en['settings.diagnosticCopy'] }))
  })
})
