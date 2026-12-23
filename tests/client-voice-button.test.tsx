// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VoiceCliStatus } from '../src/protocol.ts'
import { en } from '../src/client/locales.ts'

const apiMocks = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  transcribeWav: vi.fn(),
}))

vi.mock('../src/client/api.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/client/api.ts')>()
  return { ...actual, fetchStatus: apiMocks.fetchStatus, transcribeWav: apiMocks.transcribeWav }
})

const recorderMocks = vi.hoisted(() => ({
  instances: [] as Array<{
    start: ReturnType<typeof vi.fn>
    stop: ReturnType<typeof vi.fn>
    cancel: ReturnType<typeof vi.fn>
    onInterrupted?: () => void
  }>,
  startImpl: undefined as undefined | (() => Promise<void>),
  stopImpl: undefined as undefined | (() => Promise<Blob>),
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
    cancel = vi.fn(async () => undefined)
    onInterrupted?: () => void
    constructor(onInterrupted?: () => void) {
      this.onInterrupted = onInterrupted
      recorderMocks.instances.push(this)
    }
  }
  return { ...actual, VoiceRecorder: MockVoiceRecorder }
})

import { ApiFailure } from '../src/client/api.ts'
import { RecorderError } from '../src/client/recorder.ts'
import { VoiceButton } from '../src/client/VoiceButton.tsx'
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
    settings: { cliPath: 'C:/audio/audiocpp_cli.exe', modelsRoot: 'C:/models', model: '', backend: 'auto', language: 'fr', pythonPath: '', modelManagerPath: '', maxDurationSeconds: '120' },
    editable: true,
    maxDurationSeconds: 120,
    cli: { state: 'ready', version: '0.9.7', backends: ['cpu', 'cuda'] },
    catalog: { state: 'ready' },
    modelId: 'model_q8',
    autoModel: true,
    models: [],
    languages: ['fr', 'en'],
    backends: [{ id: 'cuda', label: 'CUDA', deviceName: 'CUDA0' }],
    activeBackend: { id: 'cuda', label: 'CUDA', deviceName: 'CUDA0' },
    manager: { state: 'ready', pythonVersion: '3.13' },
    downloads: [],
    download: { state: 'idle' },
    ready: true,
    setupIssue: 'none',
    ...overrides,
  }
}

const hosts: HTMLElement[] = []

function renderButton(overrides: Partial<Parameters<typeof VoiceButton>[0]> = {}) {
  const state = { revision: 0, text: '', undoes: 0 }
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
      state.text = ''
      editor.textContent = ''
    }
  })
  const mount = document.createElement('div')
  host.append(editor, mount)
  document.body.append(host)
  hosts.push(host)

  const captureInsertion = vi.fn(() => ({ draftRev: state.revision, start: state.text.length, end: state.text.length }))
  const insertText = vi.fn((text: string, span: unknown) => {
    const incoming = span as { draftRev?: number } | null
    if (incoming?.draftRev !== state.revision) return false
    state.text += text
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

beforeEach(() => {
  apiMocks.fetchStatus.mockReset().mockResolvedValue(status())
  apiMocks.transcribeWav.mockReset().mockResolvedValue('Bonjour le monde')
  recorderMocks.instances.length = 0
  recorderMocks.startImpl = undefined
  recorderMocks.stopImpl = undefined
})

afterEach(() => {
  cleanup()
  for (const host of hosts.splice(0)) host.remove()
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
})
