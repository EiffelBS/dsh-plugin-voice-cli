// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VoiceCliStatus } from '../src/protocol.ts'
import { en } from '../src/client/locales.ts'
import type { Translate } from '../src/client/VoiceButton.tsx'

const apiMocks = vi.hoisted(() => ({
  fetchStatus: vi.fn(),
  speakText: vi.fn(),
}))

vi.mock('../src/client/api.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/client/api.ts')>()
  return { ...actual, fetchStatus: apiMocks.fetchStatus, speakText: apiMocks.speakText }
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

import { ListenMessageButton } from '../src/client/ListenMessageButton.tsx'
import { assistantTextForAction, draftTextOf } from '../src/client/controls.ts'
import {
  emitAssistantFinalized,
  resetAssistantAutoReadState,
  setAssistantDictationBusy,
} from '../src/client/assistant-auto-read.ts'

const t: Translate = (key, params) => {
  let value: string = (en as Record<string, string>)[key] ?? key
  if (params !== undefined) {
    for (const [name, replacement] of Object.entries(params)) value = value.replaceAll(`{${name}}`, String(replacement))
  }
  return value
}

function status(overrides: Partial<VoiceCliStatus> = {}): VoiceCliStatus {
  return {
    pluginVersion: '0.3.0',
    settings: {
      cliPath: 'C:/audio/audiocpp_cli.exe', modelsRoot: '', model: '', backend: 'auto', language: 'fr',
      pythonPath: '', modelManagerPath: '', maxDurationSeconds: '120', persistentServer: 'off', idleUnloadMs: '0',
      dictationMode: 'toggle', silenceStopSeconds: '0', ttsModel: '', ttsVoice: '', ttsLanguage: 'auto', autoReadAfterInsert: 'off', autoReadAssistantReplies: 'off',
    },
    editable: true,
    maxDurationSeconds: 120,
    silenceStopSeconds: 0,
    vadModelId: '',
    vadDownloads: [],
    server: { state: 'off' },
    cli: { state: 'ready', version: '0.9.7', backends: ['cpu'] },
    catalog: { state: 'ready' },
    modelId: 'model_q8',
    autoModel: true,
    models: [],
    ttsModelId: '',
    ttsAutoModel: true,
    ttsModels: [],
    ttsDownloads: [],
    languages: ['fr'],
    backends: [{ id: 'cpu', label: 'CPU', deviceName: 'CPU' }],
    activeBackend: { id: 'cpu', label: 'CPU', deviceName: 'CPU' },
    manager: { state: 'unavailable', reason: 'manager-missing' },
    downloads: [],
    download: { state: 'idle' },
    modelsRootFreeBytes: null,
    modelsRootResolved: 'C:/audio/models',
    ready: true,
    setupIssue: 'none',
    ...overrides,
  }
}

/** A turn container shaped like the chat: assistant prose, then the turn tail carrying the action. */
function renderMessageButton(sessionId?: string): { host: HTMLElement; openSettings: ReturnType<typeof vi.fn> } {
  const host = document.createElement('div')
  const turn = document.createElement('div')
  const process = document.createElement('div')
  process.setAttribute('data-turn-process', '2')
  const thinking = document.createElement('p')
  thinking.textContent = 'Thinking should not be read'
  process.append(thinking)
  const toolCalls = document.createElement('div')
  toolCalls.setAttribute('data-turn-process-tool-calls', '1')
  const toolOutput = document.createElement('p')
  toolOutput.textContent = 'Tool output should not be read'
  toolCalls.append(toolOutput)
  const reasoning = document.createElement('div')
  reasoning.className = 'x_reasoning preview'
  const reasoningText = document.createElement('p')
  reasoningText.textContent = 'Reasoning preview should not be read'
  reasoning.append(reasoningText)
  const assistant = document.createElement('div')
  const paragraph = document.createElement('p')
  paragraph.textContent = 'Bonjour le monde'
  const tail = document.createElement('div')
  tail.setAttribute('data-turn-tail', '3')
  assistant.append(paragraph)
  tail.append(document.createElement('div'))
  turn.append(process, toolCalls, reasoning, assistant, tail)
  host.append(turn)
  document.body.append(host)
  const mount = document.createElement('div')
  tail.append(mount)
  const openSettings = vi.fn(() => true)
  render(<ListenMessageButton t={t} messageId="msg-1" sessionId={sessionId} openSettings={openSettings} />, { container: mount })
  return { host, openSettings }
}

beforeEach(() => {
  resetAssistantAutoReadState()
  apiMocks.fetchStatus.mockReset().mockResolvedValue(status())
  apiMocks.speakText.mockReset().mockResolvedValue(new Blob([new Uint8Array(44)], { type: 'audio/wav' }))
  playerMocks.playAudioBlob.mockReset().mockImplementation(() => {
    const stop = vi.fn()
    playerMocks.stops.push(stop)
    return stop
  })
  playerMocks.stopCurrentPlayback.mockReset()
})

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

describe('ListenMessageButton', () => {
  it('resolves the surrounding assistant prose and the draft text blocks', async () => {
    const { host } = renderMessageButton()
    const button = await screen.findByRole('button', { name: en.listenMessage })
    expect(assistantTextForAction(button)).toBe('Bonjour le monde')
    const editor = document.createElement('div')
    editor.innerHTML = '<p>Premier paragraphe.</p><p>Deuxième paragraphe.</p>'
    document.body.append(editor)
    expect(draftTextOf(editor)).toBe('Premier paragraphe.\nDeuxième paragraphe.')
    expect(host).toBeTruthy()
  })

  it('reads only the reply inside the turn tail, never the process narration around it', () => {
    const host = document.createElement('div')
    const turn = document.createElement('div')
    const process = document.createElement('div')
    process.setAttribute('data-turn-process', '2')
    const thinking = document.createElement('p')
    thinking.textContent = 'Thinking beside the tail'
    process.append(thinking)
    const tail = document.createElement('div')
    tail.setAttribute('data-turn-tail', '4')
    const reply = document.createElement('p')
    reply.textContent = 'Réponse finale'
    tail.append(reply)
    turn.append(process, tail)
    host.append(turn)
    document.body.append(host)
    const anchor = document.createElement('button')
    tail.append(anchor)
    expect(assistantTextForAction(anchor)).toBe('Réponse finale')
  })

  it('reads a bare-text reply with no prose elements, excluding action labels', () => {
    const host = document.createElement('div')
    const tail = document.createElement('div')
    tail.setAttribute('data-turn-tail', '5')
    tail.append(document.createTextNode('Salut ! Ça va super, merci — et toi ?'))
    const actions = document.createElement('div')
    const copyButton = document.createElement('button')
    copyButton.textContent = 'Copier'
    const anchor = document.createElement('span')
    actions.append(copyButton, anchor)
    tail.append(actions)
    host.append(tail)
    document.body.append(host)
    expect(assistantTextForAction(anchor)).toBe('Salut ! Ça va super, merci — et toi ?')
  })

  it('reads a bare-text reply beside the tail, never the action-row metadata', () => {
    const host = document.createElement('div')
    const turn = document.createElement('div')
    const process = document.createElement('button')
    process.setAttribute('data-turn-process', '6')
    process.textContent = 'Terminé en 17s'
    const markdown = document.createElement('div')
    markdown.append(document.createTextNode('Salut ! Ça va super, merci — et toi, comment ça va de ton côté ?'))
    const tail = document.createElement('div')
    tail.setAttribute('data-turn-tail', '6')
    const actions = document.createElement('div')
    actions.className = 'x_actions'
    const copyButton = document.createElement('button')
    copyButton.textContent = 'Copier'
    const usage = document.createElement('span')
    usage.textContent = 'Utilisation Jeton 15.9K'
    const clock = document.createElement('span')
    clock.textContent = '13:36'
    const anchor = document.createElement('span')
    anchor.className = 'vc-listenAction'
    actions.append(copyButton, usage, clock, anchor)
    tail.append(actions)
    turn.append(process, markdown, tail)
    host.append(turn)
    document.body.append(host)
    expect(assistantTextForAction(anchor)).toBe('Salut ! Ça va super, merci — et toi, comment ça va de ton côté ?')
  })

  it('reads the reply flow item before the tail inside a multi-turn column', () => {
    const host = document.createElement('div')
    const column = document.createElement('div')
    const previousTail = document.createElement('div')
    previousTail.setAttribute('data-turn-tail', '5')
    const previousReply = document.createElement('p')
    previousReply.textContent = 'Réponse précédente à ne pas lire'
    previousTail.append(previousReply)
    const process = document.createElement('button')
    process.setAttribute('data-turn-process', '6')
    process.textContent = 'Terminé en 7s'
    const markdown = document.createElement('div')
    markdown.innerHTML = '<p>Salut ! 👋 Ça va ?</p><ul><li><strong>Coder</strong> : lire et écrire des fichiers dans ton espace de travail (<code>E:\\Documents\\deepseek-harness\\default-workspace</code>).</li><li>Explorer le projet.</li></ul>'
    const tail = document.createElement('div')
    tail.setAttribute('data-turn-tail', '6')
    const actions = document.createElement('div')
    actions.className = 'x_actions'
    const usage = document.createElement('span')
    usage.textContent = 'Utilisation Jeton 18.6K 13:56'
    const anchor = document.createElement('span')
    anchor.className = 'vc-listenAction'
    actions.append(usage, anchor)
    tail.append(actions)
    column.append(previousTail, process, markdown, tail)
    host.append(column)
    document.body.append(host)
    expect(assistantTextForAction(anchor)).toBe('Salut ! 👋 Ça va ?\nCoder : lire et écrire des fichiers dans ton espace de travail.\nExplorer le projet.')
  })

  it('explains the missing reading voice and offers the settings', async () => {
    const { openSettings } = renderMessageButton()
    fireEvent.click(await screen.findByRole('button', { name: en.listenMessage }))
    expect(await screen.findByText(en.listenNoModel)).toBeTruthy()
    expect(apiMocks.speakText).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: en.openSettings }))
    expect(openSettings).toHaveBeenCalledTimes(1)
  })

  it('reads the message aloud and stops from the same button', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ ttsModelId: 'kokoro_82m_q8_0' }))
    renderMessageButton()
    fireEvent.click(await screen.findByRole('button', { name: en.listenMessage }))
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalledWith('Bonjour le monde', expect.any(AbortSignal)))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stopListening })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: en.stopListening }))
    expect(playerMocks.stops[0]).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: en.listenMessage })).toBeTruthy())
  })

  it('stops the reading on Escape from anywhere in the window', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ ttsModelId: 'kokoro_82m_q8_0' }))
    renderMessageButton()
    fireEvent.click(await screen.findByRole('button', { name: en.listenMessage }))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stopListening })).toBeTruthy())
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(playerMocks.stops[0]).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.getByRole('button', { name: en.listenMessage })).toBeTruthy())
  })

  it('reads a reply aloud on its own when the turn just finalized and the setting is on', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, autoReadAssistantReplies: 'on' },
      ttsModelId: 'kokoro_82m_q8_0',
    }))
    renderMessageButton('session-1')
    await screen.findByRole('button', { name: en.listenMessage })
    emitAssistantFinalized('session-1', 3)
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalledWith('Bonjour le monde', expect.any(AbortSignal)))
    await waitFor(() => expect(screen.getByRole('button', { name: en.stopListening })).toBeTruthy())
  })

  it('honors a finalization emitted just before the action mounted, but not a stale one', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, autoReadAssistantReplies: 'on' },
      ttsModelId: 'kokoro_82m_q8_0',
    }))
    emitAssistantFinalized('session-1', 3, Date.now() - 31_000)
    renderMessageButton('session-1')
    await screen.findByRole('button', { name: en.listenMessage })
    // Give the mount attempt its chance; a stale hint must stay silent.
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(apiMocks.speakText).not.toHaveBeenCalled()
  })

  it('stays silent by default, without a session, and while the scope is draft-only', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({ ttsModelId: 'kokoro_82m_q8_0' }))
    renderMessageButton('session-1')
    await screen.findByRole('button', { name: en.listenMessage })
    emitAssistantFinalized('session-1', 3)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(apiMocks.speakText).not.toHaveBeenCalled()
  })

  it('waits out a dictation instead of speaking over the microphone', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, autoReadAssistantReplies: 'on' },
      ttsModelId: 'kokoro_82m_q8_0',
    }))
    renderMessageButton('session-1')
    await screen.findByRole('button', { name: en.listenMessage })
    setAssistantDictationBusy('session-1', true)
    emitAssistantFinalized('session-1', 3)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(apiMocks.speakText).not.toHaveBeenCalled()
    setAssistantDictationBusy('session-1', false)
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalledWith('Bonjour le monde', expect.any(AbortSignal)))
  })

  it('stays silent without a reading voice and shows no notice when synthesis fails', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, autoReadAssistantReplies: 'on' },
      ttsModelId: 'kokoro_82m_q8_0',
    }))
    apiMocks.speakText.mockRejectedValue(new Error('synthesis exploded'))
    renderMessageButton('session-1')
    await screen.findByRole('button', { name: en.listenMessage })
    emitAssistantFinalized('session-1', 3)
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('button', { name: en.listenMessage })).toBeTruthy())
    expect(screen.queryByText(en.listenFailed)).toBeNull()
    expect(screen.queryByText(en.listenNoModel)).toBeNull()
  })

  it('reads only once when a click already superseded the automatic hint', async () => {
    apiMocks.fetchStatus.mockResolvedValue(status({
      settings: { ...status().settings, autoReadAssistantReplies: 'on' },
      ttsModelId: 'kokoro_82m_q8_0',
    }))
    setAssistantDictationBusy('session-1', true)
    emitAssistantFinalized('session-1', 3)
    renderMessageButton('session-1')
    fireEvent.click(await screen.findByRole('button', { name: en.listenMessage }))
    await waitFor(() => expect(apiMocks.speakText).toHaveBeenCalledTimes(1))
    setAssistantDictationBusy('session-1', false)
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(apiMocks.speakText).toHaveBeenCalledTimes(1)
  })
})
