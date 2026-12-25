// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelView, VoiceCliStatus } from '../src/protocol.ts'
import { en } from '../src/client/locales.ts'
import {
  createReadingKey,
  releaseAssistantReading,
  resetAssistantAutoReadState,
  tryClaimAssistantReading,
} from '../src/client/assistant-auto-read.ts'

const apiMocks = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  saveSettings: vi.fn(),
  transcribeWav: vi.fn(),
  speakText: vi.fn(),
}))

vi.mock('../src/client/api.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/client/api.ts')>()
  return { ...actual, fetchStatus: apiMocks.fetchStatus, saveSettings: apiMocks.saveSettings, transcribeWav: apiMocks.transcribeWav, speakText: apiMocks.speakText }
})

const playerMocks = vi.hoisted(() => ({
  playAudioBlob: vi.fn(),
  stopCurrentPlayback: vi.fn(),
  stops: [] as Array<ReturnType<typeof vi.fn>>,
}))

vi.mock('../src/client/player.ts', () => ({
  playAudioBlob: playerMocks.playAudioBlob,
  stopCurrentPlayback: playerMocks.stopCurrentPlayback,
}))

const recorderMocks = vi.hoisted(() => ({
  instances: [] as Array<{
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    stopSamples: ReturnType<typeof vi.fn>
    snapshotSamples: ReturnType<typeof vi.fn>
    cancel: ReturnType<typeof vi.fn>
    onInterrupted?: () => void
    startedAtMs: number
    options?: {
      silenceStopSeconds?: number
      segmentedSilence?: boolean
      onSilenceStop?: () => void
      onSilenceSegment?: (event: { speechEndedAtMs: number }) => void
      onSilenceEmptyStop?: () => void
    }
  }>,
  startImpl: undefined as undefined | (() => Promise<void>),
  stopImpl: undefined as undefined | (() => Promise<Blob>),
  segmentSamplesLength: 960000,
}))

vi.mock('../src/client/recorder.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/client/recorder.ts')>()
  class MockVoiceRecorder {
    start = vi.fn(async () => {
      if (recorderMocks.startImpl !== undefined) await recorderMocks.startImpl()
    })
    stop = vi.fn(async () => {
      if (recorderMocks.stopImpl !== undefined) return await recorderMocks.stopImpl()
      return new Blob([new Uint8Array(44 + 8000)], { type: 'audio/wav' })
    })
    stopSamples = vi.fn(async () => new Float32Array(recorderMocks.segmentSamplesLength))
    snapshotSamples = vi.fn(async () => new Float32Array(recorderMocks.segmentSamplesLength))
    cancel = vi.fn(async () => undefined)
    onInterrupted?: () => void
    startedAtMs = 0
    options?: {
      silenceStopSeconds?: number
      segmentedSilence?: boolean
      onSilenceStop?: () => void
      onSilenceSegment?: (event: { speechEndedAtMs: number }) => void
      onSilenceEmptyStop?: () => void
    }
    constructor(onInterrupted?: () => void, options?: MockVoiceRecorder['options']) {
      this.onInterrupted = onInterrupted
      this.options = options
      recorderMocks.instances.push(this)
    }
  }
  return { ...actual, VoiceRecorder: MockVoiceRecorder }
})

import { ApiFailure } from '../src/client/api.ts'
import { voiceControlForTarget, type VoiceControl } from '../src/client/controls.ts'
import { RecorderError } from '../src/client/recorder.ts'
import { VoiceButton, quickPanelPosition } from '../src/client/VoiceButton.tsx'
import type { Translate } from '../src/client/VoiceButton.tsx'

const t: Translate = (key, params) => {
  let value: string = (en as Record<string, string>)[key] ?? key
  if (params !== undefined) {
    for (const [name, replacement] of Object.entries(params)) value = value.replaceAll(`{${name}}`, String(replacement))
  }
  return value
}

function status(overrides: Partial<VoiceCliStatus> = {}): VoiceCliStatus {
  return {
    pluginVersion: '0.1.1',
    settings: { cliPath: 'C:/audio/audiocpp_cli.exe', modelsRoot: 'C:/models', model: '', backend: 'auto', language: 'fr', pythonPath: '', modelManagerPath: '', maxDurationSeconds: '120', persistentServer: 'off', idleUnloadMs: '0', dictationMode: 'toggle', silenceStopSeconds: '0', ttsModel: '', ttsVoice: '', ttsLanguage: 'auto', autoReadAfterInsert: 'off', autoReadAssistantReplies: 'off' },
    editable: true,
    maxDurationSeconds: 120,
    silenceStopSeconds: 0,
    vadModelId: '',
    vadDownloads: [],
    server: { state: 'off' },
    cli: { state: 'ready', version: '0.9.7', backends: ['cpu', 'cuda'] },
    catalog: { state: 'ready' },
    modelId: 'model_q8',
    autoModel: true,
    ttsModelId: '',
    ttsAutoModel: true,
    ttsModels: [],
    ttsDownloads: [],
    models: [],
    languages: ['fr', 'en'],
    backends: [{ id: 'cuda', label: 'CUDA', deviceName: 'CUDA0' }],
    activeBackend: { id: 'cuda', label: 'CUDA', deviceName: 'CUDA0' },
    manager: { state: 'ready', pythonVersion: '3.13' },
    downloads: [],
    download: { state: 'idle' },
    modelsRootFreeBytes: null,
    modelsRootResolved: 'C:/models',
    ready: true,
    setupIssue: 'none',
    ...overrides,
  }
}

const hosts: HTMLElement[] = []

const clipboardWrite = vi.fn(async (_text: string) => undefined)

function renderButton(overrides: Partial<Parameters<typeof VoiceButton>[0]> = {}) {
  const state: {
    revision: number
    text: string
    undoes: number
    beforeInsert: string | null
    hostSelection: { start: number; end: number } | null
  } = { revision: 0, text: '', undoes: 0, beforeInsert: null, hostSelection: null }
  const host = document.createElement('div')
  const editor = document.createElement('div')
  editor.setAttribute('role', 'textbox')
  editor.setAttribute('contenteditable', 'true')
  editor.tabIndex = 0
  editor.textContent = ''
  editor.addEventListener('keydown', (event) => {
    const keyboard = event as KeyboardEvent
    if ((keyboard.ctrlKey || keyboard.metaKey) && !keyboard.altKey && !keyboard.shiftKey && keyboard.key.toLowerCase() === 'z') {
      event.preventDefault()
      state.undoes += 1
      state.revision += 1
      state.text = state.beforeInsert ?? ''
      editor.textContent = state.text
    }
  })
  const mount = document.createElement('div')
  host.append(editor, mount)
  document.body.append(host)
  hosts.push(host)

  const captureInsertion = vi.fn(() => state.hostSelection !== null
    ? { draftRev: state.revision, start: state.hostSelection.start, end: state.hostSelection.end }
    : { draftRev: state.revision, start: state.text.length, end: state.text.length })
  const insertText = vi.fn((text: string, span: unknown) => {
    const incoming = span as { draftRev?: number; start?: number; end?: number } | null
    if (incoming?.draftRev !== state.revision) return false
    const start = incoming?.start ?? state.text.length
    const end = incoming?.end ?? start
    state.beforeInsert = state.text
    state.text = state.text.slice(0, start) + text + state.text.slice(end)
    state.revision += 1
    editor.textContent = state.text
    return true
  })
  const onActiveChange = vi.fn()
  const openSettings = vi.fn(() => true)
  const element = (
    <VoiceButton
      t={t}
      sessionId="session-1"
      inputActions={{ captureInsertion, insertText }}
      onActiveChange={onActiveChange}
      openSettings={openSettings}
      {...overrides}
    />
  )
  const view = render(element, { container: mount })
  return {
    ...view,
    host,
    editor,
    state,
    element,
    insertText,
    captureInsertion,
    onActiveChange,
    openSettings,
    typeInDraft(next: string) {
      state.text = next
      state.revision += 1
      editor.textContent = next
      fireEvent.input(editor)
    },
    seedDraft(next: string) {
      state.text = next
      editor.textContent = next
    },
    selectDraftRange(start: number, end: number) {
      const node = editor.firstChild
      if (node === null) throw new Error('editor has no text node to select')
      const range = document.createRange()
      range.setStart(node, start)
      range.setEnd(node, end)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
    },
  }
}

async function dictate(button: ReturnType<typeof renderButton>): Promise<void> {
  fireEvent.click(screen.getByRole('button', { name: en.dictate }))
  await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: en.stop }))
}

async function waitForIdleWithTranscript(button: ReturnType<typeof renderButton>): Promise<void> {
  await waitFor(() => expect(button.state.text).toBe('Bonjour le monde'))
  await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
}

/** The registered shortcut control for this composer, with jsdom visibility stubbed. */
function visibleControlFor(button: ReturnType<typeof renderButton>): VoiceControl {
  const root = button.container.querySelector('[data-voice-cli-control]')
  if (root !== null) {
    Object.defineProperty(root, 'getClientRects', { value: () => [{ width: 28, height: 28 }] })
  }
  const control = voiceControlForTarget(button.editor)
  if (control === undefined) throw new Error('no voice control registered for the test composer')
  return control
}

function pushToTalkStatus(): VoiceCliStatus {
  return status({ settings: { ...status().settings, dictationMode: 'push-to-talk' } })
}

/** Toggle dictation with the silence stop on (segmented flushes). */
function silenceStatus(): VoiceCliStatus {
  return status({
    settings: { ...status().settings, silenceStopSeconds: '2' },
    silenceStopSeconds: 2,
  })
}

/** Automatic read-after-insert on, with a reading voice installed. */
function autoReadStatus(overrides: Partial<VoiceCliStatus> = {}): VoiceCliStatus {
  return status({
    settings: { ...status().settings, autoReadAfterInsert: 'on' },
    ttsModelId: 'kokoro_82m_q8_0',
    ttsAutoModel: true,
    ...overrides,
  })
}

function quickModel(overrides: Partial<ModelView> & Pick<ModelView, 'id' | 'label' | 'family' | 'familyName'>): ModelView {
  return {
    precision: 'q8_0', sizeBytes: null, languages: ['en'], acceptsLanguage: true, status: 'supported',
    voices: [], defaultVoice: '', ...overrides,
  }
}

const quickAsrFast = quickModel({ id: 'asr_fast_q8', label: 'Fast ASR Q8', family: 'fast_asr', familyName: 'Fast ASR', languages: ['fr', 'en'] })
const quickAsrAccurate = quickModel({ id: 'asr_accurate_q8', label: 'Accurate ASR Q8', family: 'accurate_asr', familyName: 'Accurate ASR', languages: ['en'] })
const quickKokoro = quickModel({ id: 'kokoro_q8', label: 'Kokoro Q8', family: 'kokoro', familyName: 'Kokoro', languages: ['en', 'fr'], voices: ['alice', 'bob'], defaultVoice: 'alice' })
const quickPiper = quickModel({ id: 'piper_q8', label: 'Piper Q8', family: 'piper', familyName: 'Piper', languages: ['en'] })

/** Status with two installed speech models and two reading voices, automatic on both sides. */
function quickOptionsStatus(overrides: Partial<VoiceCliStatus> = {}): VoiceCliStatus {
  return status({
    settings: {
      ...status().settings, model: '', language: 'fr', ttsModel: '', ttsVoice: 'alice', ttsLanguage: 'fr',
    },
    modelId: quickAsrFast.id,
    autoModel: true,
    models: [quickAsrFast, quickAsrAccurate],
    ttsModelId: quickKokoro.id,
    ttsAutoModel: true,
    ttsModels: [quickKokoro, quickPiper],
    ...overrides,
  })
}

beforeEach(() => {
  apiMocks.fetchStatus.mockReset().mockResolvedValue(status())
  apiMocks.saveSettings.mockReset().mockResolvedValue(undefined)
  apiMocks.transcribeWav.mockReset().mockResolvedValue('Bonjour le monde')
  recorderMocks.instances.length = 0
  recorderMocks.startImpl = undefined
  recorderMocks.stopImpl = undefined
  clipboardWrite.mockClear()
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: clipboardWrite },
  })
  window.localStorage.clear()
  window.getSelection()?.removeAllRanges()
  resetAssistantAutoReadState()
  playerMocks.stopCurrentPlayback.mockReset()
})

afterEach(() => {
  cleanup()
  for (const host of hosts.splice(0)) host.remove()
})

describe('quickPanelPosition', () => {
  it('keeps the panel inside the right edge when the button is at the edge', () => {
    const pos = quickPanelPosition({ right: 1512, top: 900 }, { width: 1512, height: 982 })
    expect(pos.left).toBe(1512 - 8 - 340)
    expect(pos.bottom).toBeGreaterThanOrEqual(8)
  })

  it('keeps the panel top on screen when the button sits high in the window', () => {
    const pos = quickPanelPosition({ right: 900, top: 120 }, { width: 1512, height: 982 })
    // Panel top = height - bottom - panelHeight stays >= 8.
    expect(982 - pos.bottom - 560).toBeGreaterThanOrEqual(8)
    expect(pos.bottom).toBeLessThan(982 - 120 + 8)
  })

  it('fits a small viewport without negative offsets', () => {
    const pos = quickPanelPosition({ right: 320, top: 40 }, { width: 360, height: 480 })
    expect(pos.left).toBe(8)
    expect(pos.bottom).toBe(8)
  })
})

describe('VoiceButton', () => {
  it('records, transcribes, focuses the draft, and inserts at the captured cursor', async () => {
    const button = renderButton()
    const trigger = screen.getByRole('button', { name: en.dictate })
    expect(trigger).toBeTruthy()
    expect(button.onActiveChange).toHaveBeenLastCalledWith(false)

    fireEvent.click(trigger)
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    expect(recorderMocks.instances).toHaveLength(1)
    expect(button.onActiveChange).toHaveBeenLastCalledWith(true)
    expect(screen.getByText(/Recording/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1))
    const [blob, signal] = apiMocks.transcribeWav.mock.calls[0] as [Blob, AbortSignal]
    expect(blob).toBeInstanceOf(Blob)
    expect(signal).toBeInstanceOf(AbortSignal)
    await waitForIdleWithTranscript(button)
    expect(button.insertText).toHaveBeenCalledWith('Bonjour le monde', { draftRev: 0, start: 0, end: 0 })
    expect(document.activeElement).toBe(button.editor)
    expect(button.onActiveChange).toHaveBeenLastCalledWith(false)
    expect(screen.getByRole('button', { name: en.undoLast })).toBeTruthy()
  })

  it('guides setup when the Host is not ready and opens plugin settings', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ ready: false, setupIssue: 'cli', cli: { state: 'not-configured' } }))
    const { openSettings, onActiveChange } = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByText(en.setupNeeded)).toBeTruthy())
    expect(recorderMocks.instances).toHaveLength(0)
    expect(onActiveChange).toHaveBeenLastCalledWith(true)
    fireEvent.click(screen.getByRole('button', { name: en.openSettings }))
    expect(openSettings).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: en.dismiss }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(onActiveChange).toHaveBeenLastCalledWith(false)
  })

  it('falls back to written setup guidance when navigation is unavailable', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ ready: false, setupIssue: 'model' }))
    const denySettings = vi.fn(() => false)
    renderButton({ openSettings: denySettings })
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByText(en.setupNeeded)).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: en.openSettings }))
    expect(denySettings).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByText(en.setupManual)).toBeTruthy())
  })

  it('offers insertion when the draft changed during dictation', async () => {
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    act(() => { button.typeInDraft('brouillon') })
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(en.conflict)).toBeTruthy())
    expect(button.insertText).toHaveBeenCalledWith('Bonjour le monde', { draftRev: 0, start: 0, end: 0 })

    fireEvent.click(screen.getByRole('button', { name: en.insert }))
    await waitFor(() => expect(button.state.text).toBe('brouillonBonjour le monde'))
    expect(button.insertText).toHaveBeenLastCalledWith('Bonjour le monde', { draftRev: 1, start: 9, end: 9 })
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(screen.getByRole('button', { name: en.undoLast })).toBeTruthy()
  })

  it('reports microphone permission and device failures with retry', async () => {
    recorderMocks.startImpl = async () => { throw new RecorderError('permission') }
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByText(en.permission)).toBeTruthy())
    expect(screen.getByRole('button', { name: en.retry })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: en.dismiss }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    recorderMocks.startImpl = undefined
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
  })

  it('shows interruption feedback when the recorder reports a lost microphone', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    const instance = recorderMocks.instances[0]!
    act(() => { instance.onInterrupted?.() })
    await waitFor(() => expect(screen.getByText(en.interrupted)).toBeTruthy())
    expect(apiMocks.transcribeWav).not.toHaveBeenCalled()
  })

  it.each([
    ['empty', en.empty],
    ['busy', en.busy],
    ['failed', en.failed],
    ['timeout', en.timeout],
    ['network', en.noConnection],
  ])('maps transcription error %s to a friendly message', async (code, message) => {
    apiMocks.transcribeWav.mockRejectedValue(new ApiFailure(code, 500))
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(message)).toBeTruthy())
    expect(screen.getByRole('button', { name: en.retry })).toBeTruthy()
  })

  it('shows elapsed and remaining time for the configured limit and stops the recorder at that limit', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      maxDurationSeconds: 300,
      settings: { ...status().settings, maxDurationSeconds: '300' },
    }))
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    expect(screen.getByText(/0:00 · 5:00 left/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1))
    expect(recorderMocks.instances[0]?.stop).toHaveBeenCalledWith(300)
  })

  it('stops cleanly at the configured limit and transcribes what was recorded', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ maxDurationSeconds: 1 }))
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    await waitFor(() => expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1), { timeout: 4000 })
    expect(recorderMocks.instances[0]?.stop).toHaveBeenCalledWith(1)
    await waitForIdleWithTranscript(button)
  })

  it('names the configured limit when a recording is too long', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      maxDurationSeconds: 300,
      settings: { ...status().settings, maxDurationSeconds: '300' },
    }))
    apiMocks.transcribeWav.mockRejectedValue(new ApiFailure('audio-too-long', 400))
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(t('tooLong', { minutes: 5 }))).toBeTruthy())
  })

  it('explains that a model may not handle a very long recording when it fails', async () => {
    recorderMocks.stopImpl = async () => new Blob([new Uint8Array(44 + 32000 * 121)], { type: 'audio/wav' })
    apiMocks.transcribeWav.mockRejectedValue(new ApiFailure('cli-failed', 503))
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(en.failedLong)).toBeTruthy())
  })

  it('treats an empty transcript as feedback without inserting text', async () => {
    apiMocks.transcribeWav.mockResolvedValue('   ')
    const { insertText } = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(en.empty)).toBeTruthy())
    expect(insertText).not.toHaveBeenCalled()
  })

  it('rejects a recording shorter than the minimum without transcribing', async () => {
    recorderMocks.stopImpl = async () => new Blob([new Uint8Array(44 + 100)], { type: 'audio/wav' })
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(en.tooShort)).toBeTruthy())
    expect(apiMocks.transcribeWav).not.toHaveBeenCalled()
  })

  it('cancels recording on Escape without transcribing', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(recorderMocks.instances[0]?.cancel).toHaveBeenCalled()
    expect(apiMocks.transcribeWav).not.toHaveBeenCalled()
  })

  it('undoes the last transcript through the draft history and refocuses the editor', async () => {
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)
    expect(document.activeElement).toBe(button.editor)

    fireEvent.click(screen.getByRole('button', { name: en.undoLast }))
    await waitFor(() => expect(button.state.text).toBe(''))
    expect(button.state.undoes).toBe(1)
    expect(button.state.revision).toBe(2)
    expect(screen.queryByRole('button', { name: en.undoLast })).toBeNull()
    expect(document.activeElement).toBe(button.editor)
    expect(screen.getByText(en.undoDone)).toBeTruthy()
  })

  it('withdraws undo once the draft changes after insertion', async () => {
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)
    expect(screen.getByRole('button', { name: en.undoLast })).toBeTruthy()

    act(() => { button.typeInDraft('autre texte') })
    await waitFor(() => expect(screen.queryByRole('button', { name: en.undoLast })).toBeNull())
    expect(button.state.undoes).toBe(0)
  })

  it('resets when the session changes and respects the locked prop', async () => {
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)
    expect(screen.getByRole('button', { name: en.undoLast })).toBeTruthy()

    button.rerender(<VoiceButton {...button.element.props} t={t} sessionId="session-2" />)
    await waitFor(() => expect(screen.queryByRole('button', { name: en.undoLast })).toBeNull())
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())

    button.rerender(<VoiceButton {...button.element.props} t={t} sessionId="session-2" locked />)
    const trigger = screen.getByRole('button', { name: en.dictate }) as HTMLButtonElement
    expect(trigger.disabled).toBe(true)
  })

  it('cancels an in-progress recording when the session changes', async () => {
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    button.rerender(<VoiceButton {...button.element.props} t={t} sessionId="session-2" />)
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    const cancelCount = recorderMocks.instances[0]?.cancel.mock.calls.length ?? 0
    expect(cancelCount).toBeGreaterThan(0)
  })

  it('replaces the captured selection span when the host reports one', async () => {
    const button = renderButton()
    button.seedDraft('ancien texte')
    button.state.hostSelection = { start: 0, end: 6 }
    await dictate(button)
    await waitFor(() => expect(button.state.text).toBe('Bonjour le monde texte'))
    expect(button.insertText).toHaveBeenCalledWith('Bonjour le monde', { draftRev: 0, start: 0, end: 6 })
    expect(screen.getByRole('button', { name: en.undoLast })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: en.undoLast }))
    await waitFor(() => expect(button.state.text).toBe('ancien texte'))
  })

  it('replaces the draft selection even when the host captures only the caret', async () => {
    const button = renderButton()
    button.seedDraft('ancien texte')
    button.selectDraftRange(0, 6)
    // Older hosts hand back the caret alone, collapsed at the selection end.
    button.state.hostSelection = { start: 6, end: 6 }
    await dictate(button)
    await waitFor(() => expect(button.state.text).toBe('Bonjour le monde texte'))
    expect(button.insertText).toHaveBeenCalledWith('Bonjour le monde', { draftRev: 0, start: 0, end: 6 })

    fireEvent.click(screen.getByRole('button', { name: en.undoLast }))
    await waitFor(() => expect(button.state.text).toBe('ancien texte'))
  })

  it('keeps a finished transcription in history, copies it in one click, and survives a remount', async () => {
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)

    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const row = await screen.findByRole('button', { name: en.historyCopy })
    expect(row.textContent).toContain('Bonjour le monde')
    fireEvent.click(row)
    await waitFor(() => expect(clipboardWrite).toHaveBeenCalledWith('Bonjour le monde'))
    await waitFor(() => expect(screen.getAllByText(en.historyCopied).length).toBeGreaterThan(0))

    button.unmount()
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const remountedRow = await screen.findByRole('button', { name: en.historyCopy })
    expect(remountedRow.textContent).toContain('Bonjour le monde')
  })

  it('keeps a conflicted transcript in history even when it is discarded from the draft', async () => {
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    act(() => { button.typeInDraft('brouillon') })
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(en.conflict)).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: en.discard }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(button.state.text).toBe('brouillon')

    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const keptRow = await screen.findByRole('button', { name: en.historyCopy })
    expect(keptRow.textContent).toContain('Bonjour le monde')
  })

  it('shows the empty history state before any dictation', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    expect(await screen.findByText(en.historyEmpty)).toBeTruthy()
    expect(screen.queryByRole('button', { name: en.historyClear })).toBeNull()
    // With nothing installed, the choices point to the full settings below
    // (the settings-page wording about downloading "below" would be wrong here).
    expect(await screen.findByText(en.quickModelNone)).toBeTruthy()
    expect(screen.getByText(en.quickReadingVoiceNone)).toBeTruthy()
  })

  it('erases the whole history only after confirmation', async () => {
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)

    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    expect(await screen.findByRole('button', { name: en.historyCopy })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.historyClear }))
    fireEvent.click(screen.getByRole('button', { name: en.historyClearConfirm }))
    await waitFor(() => expect(screen.getByText(en.historyEmpty)).toBeTruthy())
    expect(window.localStorage.getItem('dsh-plugin-voice-cli:transcriptions:v1')).toBeNull()
    expect(screen.getByText(en.historyCleared)).toBeTruthy()
  })

  it('opens quick options from the gear: effective choices, history section, and the full-settings link', async () => {
    apiMocks.fetchStatus.mockResolvedValue(quickOptionsStatus())
    const { openSettings } = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const asrSelect = await screen.findByLabelText(en['settings.modelLabel']) as HTMLSelectElement
    const ttsSelect = screen.getByLabelText(en['settings.readingVoiceLabel']) as HTMLSelectElement
    // Automatic on both sides, with the models actually in use named.
    expect(asrSelect.value).toBe('')
    expect(ttsSelect.value).toBe('')
    expect(screen.getByText(t('settings.modelAutoCurrent', { model: quickAsrFast.label }))).toBeTruthy()
    expect(screen.getByText(t('settings.readingVoiceAutoCurrent', { model: quickKokoro.label }))).toBeTruthy()
    // The history section lives in the same popup.
    expect(screen.getByText(en.historyEmpty)).toBeTruthy()
    // The footer link opens the plugin page and closes the popup.
    fireEvent.click(screen.getByRole('button', { name: en.quickOpenFullSettings }))
    expect(openSettings).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByLabelText(en['settings.modelLabel'])).toBeNull())
  })

  it('saves a speech-model change immediately, resets an unsupported language, and refreshes the popup', async () => {
    const updated = quickOptionsStatus({
      settings: {
        ...quickOptionsStatus().settings, model: quickAsrAccurate.id, language: 'auto',
      },
      modelId: quickAsrAccurate.id,
      autoModel: false,
    })
    apiMocks.fetchStatus.mockReset()
      .mockResolvedValueOnce(quickOptionsStatus())
      .mockResolvedValueOnce(quickOptionsStatus())
      .mockResolvedValue(updated)
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const asrSelect = await screen.findByLabelText(en['settings.modelLabel']) as HTMLSelectElement
    fireEvent.change(asrSelect, { target: { value: quickAsrAccurate.id } })
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ model: quickAsrAccurate.id, language: 'auto' }))
    await waitFor(() => expect(asrSelect.value).toBe(quickAsrAccurate.id))
    expect(screen.queryByText(t('settings.modelAutoCurrent', { model: quickAsrFast.label }))).toBeNull()
  })

  it('saves a reading-voice change immediately and clears voice and language the new model does not declare', async () => {
    const updated = quickOptionsStatus({
      settings: {
        ...quickOptionsStatus().settings, ttsModel: quickPiper.id, ttsVoice: '', ttsLanguage: 'auto',
      },
      ttsModelId: quickPiper.id,
      ttsAutoModel: false,
    })
    apiMocks.fetchStatus.mockReset()
      .mockResolvedValueOnce(quickOptionsStatus())
      .mockResolvedValueOnce(quickOptionsStatus())
      .mockResolvedValue(updated)
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const ttsSelect = await screen.findByLabelText(en['settings.readingVoiceLabel']) as HTMLSelectElement
    fireEvent.change(ttsSelect, { target: { value: quickPiper.id } })
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ ttsModel: quickPiper.id, ttsVoice: '', ttsLanguage: 'auto' }))
    await waitFor(() => expect(ttsSelect.value).toBe(quickPiper.id))
  })

  it('saves a built-in voice change from the quick options popup immediately', async () => {
    const updated = quickOptionsStatus({
      settings: {
        ...quickOptionsStatus().settings, ttsVoice: 'bob',
      },
    })
    apiMocks.fetchStatus.mockReset()
      .mockResolvedValueOnce(quickOptionsStatus())
      .mockResolvedValueOnce(quickOptionsStatus())
      .mockResolvedValue(updated)
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const voiceSelect = await screen.findByLabelText(en['settings.voiceLabel']) as HTMLSelectElement
    expect(voiceSelect.value).toBe('alice')
    fireEvent.change(voiceSelect, { target: { value: 'bob' } })
    await waitFor(() => expect(apiMocks.saveSettings).toHaveBeenCalledWith({ ttsVoice: 'bob' }))
    await waitFor(() => expect(voiceSelect.value).toBe('bob'))
  })

  it('reports a failed quick save inside the popup, keeps the popup open, and shows the previous choice', async () => {
    apiMocks.fetchStatus.mockResolvedValue(quickOptionsStatus())
    apiMocks.saveSettings.mockRejectedValue(new ApiFailure('config-save-failed', 409))
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const asrSelect = await screen.findByLabelText(en['settings.modelLabel']) as HTMLSelectElement
    fireEvent.change(asrSelect, { target: { value: quickAsrAccurate.id } })
    expect(await screen.findByText(en.quickSaveFailed)).toBeTruthy()
    expect(screen.getByRole('dialog', { name: en.quickOptions })).toBeTruthy()
    await waitFor(() => expect(asrSelect.value).toBe(''))
  })

  it('shows a load failure with retry, recovers on retry, and closes on Escape and outside press', async () => {
    apiMocks.fetchStatus.mockReset()
      .mockResolvedValueOnce(quickOptionsStatus())
      .mockRejectedValueOnce(new ApiFailure('network', 0))
      .mockResolvedValue(quickOptionsStatus())
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    expect(await screen.findByText(en['settings.loadError'])).toBeTruthy()
    // History stays reachable even while the choices failed to load.
    expect(screen.getByText(en.historyEmpty)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en['settings.retry'] }))
    expect(await screen.findByLabelText(en['settings.modelLabel'])).toBeTruthy()

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByLabelText(en['settings.modelLabel'])).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    expect(await screen.findByLabelText(en['settings.modelLabel'])).toBeTruthy()
    fireEvent.pointerDown(document.body)
    await waitFor(() => expect(screen.queryByLabelText(en['settings.modelLabel'])).toBeNull())
  })

  it('disables the choices while a quick save is in flight and when settings are read-only', async () => {
    let releaseSave!: () => void
    apiMocks.fetchStatus.mockResolvedValue(quickOptionsStatus())
    apiMocks.saveSettings.mockImplementation(() => new Promise<void>((resolve) => { releaseSave = resolve }))
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const asrSelect = await screen.findByLabelText(en['settings.modelLabel']) as HTMLSelectElement
    const ttsSelect = screen.getByLabelText(en['settings.readingVoiceLabel']) as HTMLSelectElement
    fireEvent.change(asrSelect, { target: { value: quickAsrAccurate.id } })
    await waitFor(() => expect(asrSelect.disabled).toBe(true))
    expect(ttsSelect.disabled).toBe(true)
    act(() => { releaseSave() })
    await waitFor(() => expect(asrSelect.disabled).toBe(false))

    apiMocks.fetchStatus.mockResolvedValue(quickOptionsStatus({ editable: false }))
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    const readOnlySelect = await screen.findByLabelText(en['settings.modelLabel']) as HTMLSelectElement
    expect(readOnlySelect.disabled).toBe(true)
    expect(screen.getByText(en['settings.readOnly'])).toBeTruthy()
  })

  it('closes the popup when a dictation or a reading starts, so choices cannot land mid-run', async () => {
    apiMocks.fetchStatus.mockResolvedValue(quickOptionsStatus())
    apiMocks.speakText.mockResolvedValue(new Blob([new Uint8Array(44)], { type: 'audio/wav' }))
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    expect(await screen.findByLabelText(en['settings.modelLabel'])).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    expect(screen.queryByRole('button', { name: en.quickOptions })).toBeNull()
    expect(screen.queryByLabelText(en['settings.modelLabel'])).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitForIdleWithTranscript(button)

    fireEvent.click(screen.getByRole('button', { name: en.quickOptions }))
    expect(await screen.findByLabelText(en['settings.modelLabel'])).toBeTruthy()
    button.seedDraft('Bonjour le monde')
    fireEvent.click(screen.getByRole('button', { name: en.listen }))
    await waitFor(() => expect(screen.getByText(en.playing)).toBeTruthy())
    expect(screen.queryByRole('button', { name: en.quickOptions })).toBeNull()
    expect(screen.queryByLabelText(en['settings.modelLabel'])).toBeNull()
  })

  it('push-to-talk: holding the shortcut records, releasing the main key transcribes and inserts', async () => {
    apiMocks.fetchStatus.mockResolvedValue(pushToTalkStatus())
    const button = renderButton()
    const control = visibleControlFor(button)
    await waitFor(() => expect(control.isPushToTalk?.()).toBe(true))

    act(() => { control.pressDictation?.('Space') })
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    expect(screen.getByText(en.pushToTalkHint)).toBeTruthy()
    expect(recorderMocks.instances).toHaveLength(1)

    // A second press (or key repeat) while recording never toggles it off.
    act(() => { control.pressDictation?.('Space') })
    act(() => { control.toggleDictation() })
    expect(recorderMocks.instances).toHaveLength(1)
    expect(screen.getByRole('button', { name: en.stop })).toBeTruthy()

    // Modifiers and unrelated keys coming up are not the release.
    act(() => { control.releaseDictation?.('ShiftLeft') })
    act(() => { control.releaseDictation?.('KeyX') })
    expect(apiMocks.transcribeWav).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: en.stop })).toBeTruthy()

    act(() => { control.releaseDictation?.('Space') })
    await waitForIdleWithTranscript(button)
    expect(screen.getByRole('button', { name: en.undoLast })).toBeTruthy()

    // Undo works exactly as in toggle mode.
    fireEvent.click(screen.getByRole('button', { name: en.undoLast }))
    await waitFor(() => expect(button.state.text).toBe(''))
    expect(button.state.undoes).toBe(1)
  })

  it('push-to-talk: an uncaptured main key still stops on a real key release, not on a modifier', async () => {
    apiMocks.fetchStatus.mockResolvedValue(pushToTalkStatus())
    const button = renderButton()
    const control = visibleControlFor(button)
    await waitFor(() => expect(control.isPushToTalk?.()).toBe(true))

    act(() => { control.pressDictation?.() })
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    act(() => { control.releaseDictation?.('ControlLeft') })
    expect(apiMocks.transcribeWav).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: en.stop })).toBeTruthy()

    act(() => { control.releaseDictation?.('Space') })
    await waitForIdleWithTranscript(button)
  })

  it('push-to-talk: releasing during setup finishes as soon as recording starts', async () => {
    const gate = deferredStatus()
    apiMocks.fetchStatus.mockReset()
      .mockResolvedValueOnce(pushToTalkStatus())
      .mockImplementationOnce(() => gate.promise)
    const button = renderButton()
    const control = visibleControlFor(button)
    await waitFor(() => expect(control.isPushToTalk?.()).toBe(true))

    act(() => { control.pressDictation?.('Space') })
    act(() => { control.releaseDictation?.('Space') })
    gate.resolve(pushToTalkStatus())
    await waitForIdleWithTranscript(button)
    expect(recorderMocks.instances).toHaveLength(1)
    expect(recorderMocks.instances[0]?.stop).toHaveBeenCalled()
  })

  it('push-to-talk: losing focus keeps the recording for a manual stop instead of discarding it', async () => {
    apiMocks.fetchStatus.mockResolvedValue(pushToTalkStatus())
    const button = renderButton()
    const control = visibleControlFor(button)
    await waitFor(() => expect(control.isPushToTalk?.()).toBe(true))

    act(() => { control.pressDictation?.('Space') })
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    fireEvent.blur(window)
    expect(screen.getByRole('button', { name: en.stop })).toBeTruthy()
    expect(recorderMocks.instances[0]?.cancel).not.toHaveBeenCalled()
    expect(apiMocks.transcribeWav).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitForIdleWithTranscript(button)
  })

  it('push-to-talk: the maximum recording length still stops the run without a release', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      maxDurationSeconds: 1,
      settings: { ...pushToTalkStatus().settings, maxDurationSeconds: '120' },
    }))
    const button = renderButton()
    const control = visibleControlFor(button)
    await waitFor(() => expect(control.isPushToTalk?.()).toBe(true))

    act(() => { control.pressDictation?.('Space') })
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    await waitFor(() => expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1), { timeout: 4000 })
    expect(recorderMocks.instances[0]?.stop).toHaveBeenCalledWith(1)
    await waitForIdleWithTranscript(button)
  })

  it('toggle mode through the shortcut control is unchanged: press starts, press stops', async () => {
    const button = renderButton()
    const control = visibleControlFor(button)
    await waitFor(() => expect(control.isPushToTalk?.()).toBe(false))

    act(() => { control.toggleDictation() })
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    expect(screen.queryByText(en.pushToTalkHint)).toBeNull()
    act(() => { control.toggleDictation() })
    await waitForIdleWithTranscript(button)
    expect(screen.getByRole('button', { name: en.undoLast })).toBeTruthy()
  })

  it('a shortcut start adopts push-to-talk when the setting changed since the cached mode', async () => {
    // Mount warm-up caches toggle; the dictation start itself re-reads the
    // setting and finds push-to-talk, so the release must still stop it.
    apiMocks.fetchStatus.mockReset()
      .mockResolvedValueOnce(status())
      .mockResolvedValue(pushToTalkStatus())
    const button = renderButton()
    const control = visibleControlFor(button)
    await waitFor(() => expect(control.isPushToTalk?.()).toBe(false))

    act(() => { control.toggleDictation() })
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    await waitFor(() => expect(control.isPushToTalk?.()).toBe(true))
    act(() => { control.releaseDictation?.('Space') })
    await waitForIdleWithTranscript(button)
  })

  it('toggle mode still discards a recording when the window loses focus', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    fireEvent.blur(window)
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(recorderMocks.instances[0]?.cancel).toHaveBeenCalled()
    expect(apiMocks.transcribeWav).not.toHaveBeenCalled()
  })

  it('passes the segmented silence stop to the recorder: a flush inserts without stopping, the second expiry ends capture', async () => {
    apiMocks.fetchStatus.mockResolvedValue(silenceStatus())
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    const options = recorderMocks.instances[0]?.options
    expect(options?.silenceStopSeconds).toBe(2)
    expect(options?.segmentedSilence).toBe(true)
    expect(typeof options?.onSilenceSegment).toBe('function')
    expect(typeof options?.onSilenceEmptyStop).toBe('function')
    // First expiry: the segment is transcribed and inserted, recording continues.
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 5000 }) })
    await waitFor(() => expect(button.state.text).toBe('Bonjour le monde'))
    expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1)
    expect(recorderMocks.instances[0]?.stopSamples).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: en.stop })).toBeTruthy()
    // Second consecutive expiry without speech: capture stops for good,
    // with no extra (silent-tail) transcription.
    act(() => { options?.onSilenceEmptyStop?.() })
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(recorderMocks.instances[0]?.stopSamples).toHaveBeenCalledTimes(1)
    expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1)
    expect(button.state.text).toBe('Bonjour le monde')
  })

  it('segmented: inserts each flushed segment in spoken order while recording continues', async () => {
    apiMocks.fetchStatus.mockResolvedValue(silenceStatus())
    apiMocks.transcribeWav.mockReset()
      .mockResolvedValueOnce('Premier segment')
      .mockResolvedValueOnce('Deuxième segment')
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    const options = recorderMocks.instances[0]?.options
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 5000 }) })
    await waitFor(() => expect(button.state.text).toBe('Premier segment'))
    expect(screen.getByRole('button', { name: en.stop })).toBeTruthy()
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 20000 }) })
    await waitFor(() => expect(button.state.text).toBe('Premier segmentDeuxième segment'))
    expect(button.insertText.mock.calls.map(call => call[0])).toEqual(['Premier segment', 'Deuxième segment'])
    // Each segment kept its own history entry.
    const stored = JSON.parse(window.localStorage.getItem('dsh-plugin-voice-cli:transcriptions:v1') ?? '[]') as Array<{ text: string }>
    expect(stored.map(entry => entry.text)).toEqual(['Deuxième segment', 'Premier segment'])
    act(() => { options?.onSilenceEmptyStop?.() })
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(2)
  })

  it('segmented: auto-read replays every segment inserted during capture when silence expiry stops the run', async () => {
    apiMocks.fetchStatus.mockResolvedValue(autoReadStatus({
      settings: { ...autoReadStatus().settings, silenceStopSeconds: '2' },
      silenceStopSeconds: 2,
    }))
    apiMocks.transcribeWav.mockReset()
      .mockResolvedValueOnce('Premier segment')
      .mockResolvedValueOnce('Deuxième segment')
    apiMocks.speakText.mockReset().mockResolvedValue(new Blob([new Uint8Array(44)], { type: 'audio/wav' }))
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    const options = recorderMocks.instances[0]?.options
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 5000 }) })
    await waitFor(() => expect(button.state.text).toBe('Premier segment'))
    expect(apiMocks.speakText).not.toHaveBeenCalled()
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 20000 }) })
    await waitFor(() => expect(button.state.text).toBe('Premier segmentDeuxième segment'))
    expect(apiMocks.speakText).not.toHaveBeenCalled()
    act(() => { options?.onSilenceEmptyStop?.() })
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalledWith('Premier segment Deuxième segment', expect.any(AbortSignal)))
    await waitFor(() => expect(screen.getByText(en.playing)).toBeTruthy())
  })

  it('segmented: a slow first transcription cannot let a later segment overtake it', async () => {
    apiMocks.fetchStatus.mockResolvedValue(silenceStatus())
    let releaseFirst!: (text: string) => void
    const first = new Promise<string>((resolve) => { releaseFirst = resolve })
    apiMocks.transcribeWav.mockReset()
      .mockImplementationOnce(() => first)
      .mockResolvedValueOnce('Deuxième segment')
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    const options = recorderMocks.instances[0]?.options
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 5000 }) })
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 20000 }) })
    await waitFor(() => expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1))
    expect(button.state.text).toBe('')
    await act(async () => { releaseFirst('Premier segment') })
    await waitFor(() => expect(button.state.text).toBe('Premier segmentDeuxième segment'))
    expect(button.insertText.mock.calls.map(call => call[0])).toEqual(['Premier segment', 'Deuxième segment'])
  })

  it('segmented: the stop button transcribes the tail after the last flushed segment', async () => {
    apiMocks.fetchStatus.mockResolvedValue(silenceStatus())
    apiMocks.transcribeWav.mockReset()
      .mockResolvedValueOnce('Premier segment')
      .mockResolvedValueOnce('Segment final')
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    const options = recorderMocks.instances[0]?.options
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 5000 }) })
    await waitFor(() => expect(button.state.text).toBe('Premier segment'))
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(button.state.text).toBe('Premier segmentSegment final'))
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(2)
  })

  it('segmented: a failed segment blocks the line and is retried in its spoken place when stopping', async () => {
    apiMocks.fetchStatus.mockResolvedValue(silenceStatus())
    apiMocks.transcribeWav.mockReset()
      .mockRejectedValueOnce(new ApiFailure('network', 0))
      .mockResolvedValueOnce('Premier segment')
      .mockResolvedValueOnce('Deuxième segment')
      .mockResolvedValueOnce('Segment final')
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    const options = recorderMocks.instances[0]?.options
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 5000 }) })
    await waitFor(() => expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1))
    // The second flush queues behind the failed segment: no new call, no insert.
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 20000 }) })
    await waitFor(() => expect(recorderMocks.instances[0]?.snapshotSamples).toHaveBeenCalledTimes(1))
    expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1)
    expect(button.state.text).toBe('')
    expect(screen.getByRole('button', { name: en.stop })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(button.state.text).toBe('Premier segmentDeuxième segmentSegment final'))
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
  })

  it('segmented: a segment that keeps failing is reported when stopping, never lost silently', async () => {
    apiMocks.fetchStatus.mockResolvedValue(silenceStatus())
    apiMocks.transcribeWav.mockReset().mockRejectedValue(new ApiFailure('network', 0))
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    const options = recorderMocks.instances[0]?.options
    act(() => { options?.onSilenceSegment?.({ speechEndedAtMs: 5000 }) })
    await waitFor(() => expect(apiMocks.transcribeWav).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(en.noConnection)).toBeTruthy())
    expect(button.state.text).toBe('')
    expect(apiMocks.transcribeWav.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('leaves the silence stop at zero by default', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    expect(recorderMocks.instances[0]?.options?.silenceStopSeconds).toBe(0)
    expect(recorderMocks.instances[0]?.options?.segmentedSilence).toBe(false)
  })

  it('never arms the silence stop for a push-to-talk run', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, dictationMode: 'push-to-talk', silenceStopSeconds: '2' },
      silenceStopSeconds: 2,
    }))
    const button = renderButton()
    const control = visibleControlFor(button)
    act(() => { control.pressDictation?.('Space') })
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    expect(recorderMocks.instances[0]?.options?.silenceStopSeconds).toBe(0)
    expect(recorderMocks.instances[0]?.options?.segmentedSilence).toBe(false)
  })
})

describe('VoiceButton read-aloud', () => {
  beforeEach(() => {
    playerMocks.playAudioBlob.mockReset().mockImplementation(() => {
      const stop = vi.fn()
      playerMocks.stops.push(stop)
      return stop
    })
    playerMocks.stopCurrentPlayback.mockReset()
    apiMocks.speakText.mockReset().mockResolvedValue(new Blob([new Uint8Array(44)], { type: 'audio/wav' }))
  })

  it('offers a listen button beside the microphone', () => {
    renderButton()
    expect(screen.getByRole('button', { name: en.listen })).toBeTruthy()
    expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy()
  })

  it('explains instead of listening when the draft is empty', async () => {
    renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.listen }))
    expect(await screen.findByText(en.listenEmpty)).toBeTruthy()
    expect(apiMocks.speakText).not.toHaveBeenCalled()
  })

  it('guides to settings when no reading voice is installed', async () => {
    const button = renderButton()
    button.seedDraft('Bonjour le monde')
    fireEvent.click(screen.getByRole('button', { name: en.listen }))
    expect(await screen.findByText(en.listenNoModel)).toBeTruthy()
    expect(apiMocks.speakText).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: en.openSettings }))
    // The settings action is exercised through the feedback surface.
    expect(screen.getByText(en.listenNoModel)).toBeTruthy()
  })

  it('reads the draft aloud locally and stops cleanly', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ ttsModelId: 'kokoro_82m_q8_0', ttsAutoModel: true }))
    const button = renderButton()
    button.seedDraft('Bonjour le monde')
    fireEvent.click(screen.getByRole('button', { name: en.listen }))
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalledWith('Bonjour le monde', expect.any(AbortSignal)))
    await waitFor(() => expect(screen.getByText(en.playing)).toBeTruthy())
    expect(playerMocks.playAudioBlob).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: en.stopListening }))
    expect(playerMocks.stops[0]).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: en.listen })).toBeTruthy())
  })

  it('maps a synthesis failure to a plain explanation', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ ttsModelId: 'kokoro_82m_q8_0', ttsAutoModel: true }))
    apiMocks.speakText.mockRejectedValue(new ApiFailure('cli-failed', 503))
    const button = renderButton()
    button.seedDraft('Bonjour le monde')
    fireEvent.click(screen.getByRole('button', { name: en.listen }))
    expect(await screen.findByText(en.listenFailed)).toBeTruthy()
    expect(playerMocks.playAudioBlob).not.toHaveBeenCalled()
  })

  it('reads back only the inserted transcript after a direct dictation', async () => {
    apiMocks.fetchStatus.mockResolvedValue(autoReadStatus())
    const button = renderButton()
    button.seedDraft('brouillon existant')
    await dictate(button)
    await waitFor(() => expect(button.state.text).toBe('brouillon existantBonjour le monde'))
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalledWith('Bonjour le monde', expect.any(AbortSignal)))
    await waitFor(() => expect(screen.getByText(en.playing)).toBeTruthy())
    expect(playerMocks.playAudioBlob).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: en.stopListening }))
    expect(playerMocks.stops[0]).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: en.listen })).toBeTruthy())
  })

  it('reads back the kept transcript only after Insert is clicked on a conflict', async () => {
    apiMocks.fetchStatus.mockResolvedValue(autoReadStatus())
    const button = renderButton()
    fireEvent.click(screen.getByRole('button', { name: en.dictate }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    act(() => { button.typeInDraft('brouillon') })
    fireEvent.click(screen.getByRole('button', { name: en.stop }))
    await waitFor(() => expect(screen.getByText(en.conflict)).toBeTruthy())
    expect(apiMocks.speakText).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: en.insert }))
    await waitFor(() => expect(button.state.text).toBe('brouillonBonjour le monde'))
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalledWith('Bonjour le monde', expect.any(AbortSignal)))
    await waitFor(() => expect(screen.getByText(en.playing)).toBeTruthy())
  })

  it('does not read anything back while the setting is off, even with a voice installed', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ ttsModelId: 'kokoro_82m_q8_0', ttsAutoModel: true }))
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)
    expect(apiMocks.speakText).not.toHaveBeenCalled()
    expect(playerMocks.playAudioBlob).not.toHaveBeenCalled()
  })

  it('honours the freshest setting when it was turned off again during dictation', async () => {
    apiMocks.fetchStatus.mockReset()
      .mockResolvedValueOnce(autoReadStatus())
      .mockResolvedValueOnce(autoReadStatus())
      .mockResolvedValue(status({ ttsModelId: 'kokoro_82m_q8_0', ttsAutoModel: true }))
    const button = renderButton()
    await waitFor(() => expect(apiMocks.fetchStatus).toHaveBeenCalledTimes(1))
    await dictate(button)
    await waitForIdleWithTranscript(button)
    expect(apiMocks.fetchStatus).toHaveBeenCalledTimes(3)
    expect(apiMocks.speakText).not.toHaveBeenCalled()
  })

  it('inserts silently without a reading voice and shows no listen feedback', async () => {
    apiMocks.fetchStatus.mockResolvedValue(autoReadStatus({ ttsModelId: '', ttsAutoModel: true }))
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)
    expect(apiMocks.speakText).not.toHaveBeenCalled()
    expect(playerMocks.playAudioBlob).not.toHaveBeenCalled()
    expect(screen.queryByText(en.listenNoModel)).toBeNull()
    expect(screen.queryByText(en.autoReadFailed)).toBeNull()
  })

  it('keeps the insertion and only announces discreetly when synthesis fails', async () => {
    apiMocks.fetchStatus.mockResolvedValue(autoReadStatus())
    apiMocks.speakText.mockRejectedValue(new ApiFailure('cli-failed', 503))
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)
    expect(button.state.text).toBe('Bonjour le monde')
    expect(playerMocks.playAudioBlob).not.toHaveBeenCalled()
    expect(screen.getByText(en.autoReadFailed)).toBeTruthy()
    expect(screen.queryByText(en.listenFailed)).toBeNull()
  })

  it('stays silent when the voice is busy and keeps the insertion', async () => {
    apiMocks.fetchStatus.mockResolvedValue(autoReadStatus())
    apiMocks.speakText.mockRejectedValue(new ApiFailure('busy', 409))
    const button = renderButton()
    await dictate(button)
    await waitForIdleWithTranscript(button)
    expect(button.state.text).toBe('Bonjour le monde')
    expect(screen.queryByText(en.autoReadFailed)).toBeNull()
    expect(screen.queryByText(en.listenFailed)).toBeNull()
  })

  it('shows a stop button in the composer while another reading owns the voice', async () => {
    renderButton()
    const key = createReadingKey('external-test')
    act(() => { expect(tryClaimAssistantReading(key)).toBe(true) })
    const stop = await screen.findByRole('button', { name: en.stopListening })
    fireEvent.click(stop)
    expect(playerMocks.stopCurrentPlayback).toHaveBeenCalledTimes(1)
    act(() => { releaseAssistantReading(key) })
  })

  it('stops any ongoing reading when a dictation starts', async () => {
    const button = renderButton()
    await dictate(button)
    await waitFor(() => expect(playerMocks.stopCurrentPlayback).toHaveBeenCalled())
  })

  it('announces discreetly when playback itself fails', async () => {
    apiMocks.fetchStatus.mockResolvedValue(autoReadStatus())
    let playbackHandlers: { onStopped?: () => void; onError?: () => void } | undefined
    playerMocks.playAudioBlob.mockImplementation((_blob: Blob, handlers?: { onStopped?: () => void; onError?: () => void }) => {
      playbackHandlers = handlers
      const stop = vi.fn()
      playerMocks.stops.push(stop)
      return stop
    })
    const button = renderButton()
    await dictate(button)
    await waitFor(() => expect(screen.getByText(en.playing)).toBeTruthy())
    act(() => { playbackHandlers?.onError?.() })
    expect(screen.getByText(en.autoReadFailed)).toBeTruthy()
    await waitFor(() => expect(screen.getByRole('button', { name: en.dictate })).toBeTruthy())
    expect(button.state.text).toBe('Bonjour le monde')
  })

  it('stops the automatic reading when a new dictation starts', async () => {
    apiMocks.fetchStatus.mockResolvedValue(autoReadStatus())
    const button = renderButton()
    const control = visibleControlFor(button)
    await dictate(button)
    await waitFor(() => expect(screen.getByText(en.playing)).toBeTruthy())
    act(() => { control.toggleDictation() })
    await waitFor(() => expect(screen.getByRole('button', { name: en.stop })).toBeTruthy())
    expect(playerMocks.stops[0]).toHaveBeenCalledTimes(1)
    expect(recorderMocks.instances).toHaveLength(2)
  })
})

function deferredStatus(): { promise: Promise<VoiceCliStatus>; resolve: (status: VoiceCliStatus) => void } {
  let resolve!: (status: VoiceCliStatus) => void
  const promise = new Promise<VoiceCliStatus>((res) => { resolve = res })
  return { promise, resolve }
}
