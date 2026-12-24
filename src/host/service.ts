/**
 * Host-side orchestration for Voice CLI: settings probes, model status,
 * dictation (one-shot by default, optional warm audio.cpp server with
 * one-shot fallback), and optional model downloads.
 */
import { dirname, join, resolve } from 'node:path'
import type {
  BackendView,
  CliView,
  DetectedCliView,
  DownloadView,
  ManagerView,
  ModelView,
  ServerView,
  SetupIssue,
  VoiceCliSettings,
  VoiceCliStatus,
} from '../protocol.ts'
import { MAX_TTS_AUDIO_BYTES, MAX_TTS_TEXT_CHARS, PLUGIN_VERSION, normalizeIdleUnloadMs, normalizeMaxDurationSeconds, normalizePersistentServer, normalizeSilenceStopSeconds } from '../protocol.ts'
import {
  chooseAutomaticModel,
  chooseAutomaticTtsModel,
  chooseVadModel,
  deleteInstalledPackageFiles,
  freeSpaceBytesForPath,
  readCatalog,
  viewOf,
  type Catalog,
  type InstalledModel,
} from './catalog.ts'
import {
  detectSpeechWithCli,
  probeCli,
  resolveBackend,
  synthesizeWithCli,
  synthesisTimeoutMs,
  transcribeWithCli,
  transcriptionTimeoutMs,
  vadDetectionTimeoutMs,
  type CliProbe,
  type SynthesizeRequest,
  type TranscribeRequest,
  type VadDetectionRequest,
} from './cli.ts'
import { detectCli, type DetectedCli } from './detect-cli.ts'
import { defaultModelsRootForCli } from './install-layout.ts'
import {
  DownloadManager,
  probeManager,
  resolveManager,
  type DownloadStartResult,
  type ManagerKind,
  type ManagerProbeInfo,
  type ManagerResolution,
} from './download.ts'
import { VoiceCliError } from './errors.ts'
import { AudioServerError, PersistentAudioServer, type AudioServerDeps } from './server.ts'
import { concatWavAudio, trimWavToSpeech, validateWav, type SpeechSegment } from './wav.ts'

const PROBE_TTL_MS = 15_000
const MANAGER_TTL_MS = 30_000
const DETECTION_TTL_MS = 60_000

/**
 * Longest text one synthesis chunk may carry on the chunked retry path.
 * Some reading models reject long inputs outright (KittenTTS caps its
 * phoneme string near 510 symbols and does not segment internally), so a
 * failed long synthesis is retried sentence by sentence under this bound
 * and the WAV segments are concatenated back into one answer.
 */
const TTS_CHUNK_MAX_CHARS = 400

/**
 * Text cleanup before synthesis: emoji variation selectors (U+FE0E/U+FE0F)
 * and zero-width joiners make some model tokenizers fail outright
 * (Supertonic has no indexer entry for U+FE0F), while no reading voice
 * pronounces them. Removing them cannot change what is spoken.
 */
function sanitizeTtsText(text: string): string {
  return text.replace(/[\uFE0E\uFE0F\u200D]/g, '')
}

/** Pack a long text into sentence-boundaried chunks of at most `maxChars`. */
function splitTtsChunks(text: string, maxChars: number = TTS_CHUNK_MAX_CHARS): string[] {
  const sentences = text.match(/[^.!?…\n]+[.!?…]+["')\]]*\s*|\n+|[^\n.!?…]+/g) ?? [text]
  const chunks: string[] = []
  let current = ''
  const push = (piece: string): void => {
    if (current !== '' && current.length + 1 + piece.length > maxChars) {
      chunks.push(current)
      current = piece
    } else {
      current = current === '' ? piece : `${current} ${piece}`
    }
  }
  for (const raw of sentences) {
    let piece = raw.replace(/\s+/g, ' ').trim()
    while (piece.length > maxChars) {
      let cut = piece.lastIndexOf(' ', maxChars)
      if (cut <= 0) cut = maxChars
      push(piece.slice(0, cut).trim())
      piece = piece.slice(cut).trim()
    }
    if (piece !== '') push(piece)
  }
  if (current !== '') chunks.push(current)
  return chunks.length > 0 ? chunks : [text]
}

type ManagerInfo = ManagerProbeInfo

export interface VoiceCliServiceOptions {
  getSettings: () => VoiceCliSettings
  isEditable?: () => boolean
  /** Test seams; production uses the real audio.cpp adapters. */
  probeCli?: (cliPath: string) => Promise<CliProbe>
  /** Automatic CLI search used while no program path is configured. */
  detectCli?: () => Promise<DetectedCli | undefined>
  readCatalog?: (cliPath: string, modelsRoot: string) => Catalog
  probeManager?: (requestedPython: string, resolution: ManagerResolution | undefined, specsDir: string | undefined) => Promise<ManagerInfo>
  transcribe?: (request: TranscribeRequest) => Promise<string>
  /** Test seam for the one-shot read-aloud synthesis (`--task tts`). */
  synthesize?: (request: SynthesizeRequest) => Promise<Uint8Array>
  /** Test seam for the offline speech-detection pass used to trim silence. */
  detectSpeech?: (request: VadDetectionRequest) => Promise<SpeechSegment[]>
  /** Test seams for the persistent audio.cpp server transport. */
  audioServerDeps?: AudioServerDeps
  /** Free-space probe for the models volume; production uses statfs. */
  freeSpaceBytes?: (modelsRoot: string) => number | null
  downloadTimeoutMs?: number
  tempBase?: string
}

function effectiveModelsRoot(settings: VoiceCliSettings): string {
  if (settings.modelsRoot !== '') return resolve(settings.modelsRoot)
  if (settings.cliPath === '') return ''
  return defaultModelsRootForCli(settings.cliPath)
}

function managerInfoToView(manager: ManagerInfo): ManagerView {
  const path = manager.nativePath ?? manager.scriptPath
  return {
    state: manager.state,
    ...(manager.reason === undefined ? {} : { reason: manager.reason }),
    ...(manager.pythonVersion === undefined ? {} : { pythonVersion: manager.pythonVersion }),
    ...(manager.kind === undefined ? {} : { kind: manager.kind }),
    ...(path === undefined || path === '' ? {} : { path }),
    ...(manager.python === undefined || manager.python === '' ? {} : { pythonPath: manager.python }),
  }
}

export class VoiceCliService {
  private readonly options: VoiceCliServiceOptions
  private readonly lifetime = new AbortController()
  private readonly downloadManager: DownloadManager
  private readonly audioServer: PersistentAudioServer
  private probeCache: { key: string; value: CliProbe; at: number } | undefined
  private catalogCache: { key: string; value: Catalog } | undefined
  private managerCache: { key: string; value: ManagerInfo; at: number } | undefined
  private detectionCache: { value: DetectedCli | undefined; at: number } | undefined
  private detectionInFlight: Promise<DetectedCli | undefined> | undefined
  private dictating = false
  private speaking = false

  constructor(options: VoiceCliServiceOptions) {
    this.options = options
    this.audioServer = new PersistentAudioServer(options.audioServerDeps)
    this.downloadManager = new DownloadManager({
      timeoutMs: options.downloadTimeoutMs,
      onSettled: (outcome) => {
        // A completed install changes the installed-model scan.
        this.catalogCache = undefined
        if (outcome.state === 'failed') {
          const diagnostics = this.downloadManager?.diagnostics() ?? ''
          console.warn(`[dsh-plugin-voice-cli] model download failed (${outcome.error ?? 'unknown'}): ${diagnostics.slice(-2000)}`)
        }
      },
    })
  }

  private async probeFor(cliPath: string, force: boolean): Promise<CliProbe> {
    const now = Date.now()
    if (!force && this.probeCache !== undefined && this.probeCache.key === cliPath && now - this.probeCache.at < PROBE_TTL_MS) {
      return this.probeCache.value
    }
    const value = await (this.options.probeCli ?? probeCli)(cliPath)
    this.probeCache = { key: cliPath, value, at: now }
    return value
  }

  /**
   * Search for a verified audio.cpp program. Results (including "none") are
   * cached briefly so status polls do not respawn candidates; a forced call
   * always searches again. Concurrent callers share one search.
   */
  async detectCli(force = false): Promise<DetectedCli | undefined> {
    const now = Date.now()
    if (!force && this.detectionCache !== undefined && now - this.detectionCache.at < DETECTION_TTL_MS) {
      return this.detectionCache.value
    }
    if (this.detectionInFlight !== undefined) return this.detectionInFlight
    const search = (this.options.detectCli ?? detectCli)()
      .then((value) => {
        this.detectionCache = { value, at: Date.now() }
        return value
      })
      .finally(() => {
        if (this.detectionInFlight === search) this.detectionInFlight = undefined
      })
    this.detectionInFlight = search
    return search
  }

  private catalogFor(cliPath: string, modelsRoot: string, force: boolean): Catalog {
    const key = JSON.stringify([cliPath, modelsRoot])
    if (!force && this.catalogCache !== undefined && this.catalogCache.key === key) return this.catalogCache.value
    const value = (this.options.readCatalog ?? readCatalog)(cliPath, modelsRoot)
    this.catalogCache = { key, value }
    return value
  }

  private async managerFor(settings: VoiceCliSettings, probe: CliProbe, catalog: Catalog, force = false): Promise<ManagerInfo> {
    const cliDir = settings.cliPath === '' ? '' : dirname(resolve(settings.cliPath))
    const resolution = resolveManager(settings.modelManagerPath, settings.cliPath)
    const key = JSON.stringify([settings.pythonPath, resolution ?? null, catalog.specsDir ?? null, cliDir])
    const now = Date.now()
    if (!force && this.managerCache !== undefined && this.managerCache.key === key && now - this.managerCache.at < MANAGER_TTL_MS) {
      return this.managerCache.value
    }
    void probe
    const probed = await (this.options.probeManager ?? probeManager)(settings.pythonPath, resolution, catalog.specsDir)
    // The probe reports a missing manager file by reason alone; keep the
    // manager it located (kind and expected path) so status — and the
    // diagnostic built from it — can name the missing file precisely.
    const value: ManagerInfo = {
      ...probed,
      ...(probed.kind === undefined && resolution !== undefined ? { kind: resolution.kind } : {}),
      ...(probed.nativePath === undefined && probed.scriptPath === undefined && resolution !== undefined && resolution.path !== ''
        ? (resolution.kind === 'native' ? { nativePath: resolution.path } : { scriptPath: resolution.path })
        : {}),
    }
    this.managerCache = { key, value, at: now }
    return value
  }

  private backendsFromProbe(probe: CliProbe): BackendView[] {
    const devices = probe.devices ?? []
    const views: BackendView[] = []
    const seen = new Set<string>()
    for (const device of devices) {
      if (seen.has(device.backend)) continue
      seen.add(device.backend)
      const description = device.description !== '' && device.description !== device.name ? ` (${device.description})` : ''
      views.push({
        id: device.backend,
        label: device.backend.toUpperCase(),
        deviceName: `${device.name}${description}`,
      })
    }
    if (views.length === 0) {
      for (const backend of probe.backends ?? []) {
        if (seen.has(backend)) continue
        seen.add(backend)
        views.push({ id: backend, label: backend.toUpperCase(), deviceName: '' })
      }
    }
    return views
  }

  private resolveSelectedModel(settings: VoiceCliSettings, catalog: Catalog): { active?: InstalledModel; auto: boolean; missingExplicit: boolean } {
    if (settings.model !== '') {
      const active = catalog.models.find(model => model.id === settings.model)
      return { active, auto: false, missingExplicit: active === undefined }
    }
    return { active: chooseAutomaticModel(catalog.models), auto: true, missingExplicit: false }
  }

  /** Reading-voice counterpart of resolveSelectedModel, against the TTS catalog. */
  private resolveSelectedTtsModel(settings: VoiceCliSettings, catalog: Catalog): { active?: InstalledModel; auto: boolean; missingExplicit: boolean } {
    if (settings.ttsModel !== '') {
      const active = catalog.ttsModels.find(model => model.id === settings.ttsModel)
      return { active, auto: false, missingExplicit: active === undefined }
    }
    return { active: chooseAutomaticTtsModel(catalog.ttsModels), auto: true, missingExplicit: false }
  }

  private freeSpaceFor(settings: VoiceCliSettings): number | null {
    const modelsRoot = effectiveModelsRoot(settings)
    if (modelsRoot === '') return null
    try {
      return (this.options.freeSpaceBytes ?? freeSpaceBytesForPath)(modelsRoot)
    } catch {
      return null
    }
  }

  /** Build the complete status document for the settings page and mic preflight. */
  async status(force = false): Promise<VoiceCliStatus> {
    const settings = this.options.getSettings()
    const probe = await this.probeFor(settings.cliPath, force)
    // While no program is configured, offer the first verified program the
    // Host can find. This stays a suggestion only: `ready` below still
    // requires a saved path, so dictation starts after saving as usual.
    const detected: DetectedCliView | undefined = settings.cliPath === ''
      ? await this.detectCli(force).then(found => found === undefined
        ? undefined
        : { path: found.path, version: found.version })
      : undefined
    const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, force)
    const manager = await this.managerFor(settings, probe, catalog, force)
    const selected = this.resolveSelectedModel(settings, catalog)
    const selectedTts = this.resolveSelectedTtsModel(settings, catalog)
    const vadModel = chooseVadModel(catalog.vadModels)
    const backends = probe.state === 'ready' ? this.backendsFromProbe(probe) : []
    let activeBackend: BackendView | null = null
    let backendOk = true
    if (probe.state === 'ready') {
      const resolution = resolveBackend(probe, settings.backend)
      if (resolution.ok) {
        activeBackend = resolution.backendId === ''
          ? null
          : backends.find(backend => backend.id === resolution.backendId)
            ?? { id: resolution.backendId, label: resolution.backendId.toUpperCase(), deviceName: '' }
      } else {
        backendOk = false
      }
    }
    const cli: CliView = probe.state === 'ready'
      ? {
          state: 'ready',
          ...(probe.version === undefined ? {} : { version: probe.version }),
          ...(probe.backends === undefined ? {} : { backends: probe.backends }),
        }
      : probe.state === 'not-configured'
        ? { state: 'not-configured' }
        : probe.state === 'missing'
          ? { state: 'missing' }
          : { state: 'error', ...(probe.error === undefined ? {} : { error: probe.error }) }
    let setupIssue: SetupIssue = 'none'
    if (probe.state !== 'ready') setupIssue = 'cli'
    else if (catalog.specsDir === undefined) setupIssue = 'catalog'
    else if (selected.active === undefined) setupIssue = 'model'
    else if (!backendOk) setupIssue = 'backend'
    const models: ModelView[] = catalog.models.map(viewOf)
    const downloads: ModelView[] = catalog.downloads
    const download: DownloadView = this.downloadManager.status()
    const server: ServerView = normalizePersistentServer(settings.persistentServer) === 'on'
      ? { state: this.audioServer.state() }
      : { state: 'off' }
    return {
      pluginVersion: PLUGIN_VERSION,
      settings,
      editable: this.options.isEditable?.() ?? false,
      maxDurationSeconds: normalizeMaxDurationSeconds(settings.maxDurationSeconds),
      silenceStopSeconds: normalizeSilenceStopSeconds(settings.silenceStopSeconds),
      vadModelId: vadModel?.id ?? '',
      vadDownloads: catalog.vadDownloads,
      server,
      cli,
      ...(detected === undefined ? {} : { detectedCli: detected }),
      catalog: { state: catalog.specsDir === undefined ? 'missing' : 'ready' },
      modelId: selected.active?.id ?? '',
      autoModel: selected.auto,
      models,
      ttsModelId: selectedTts.active?.id ?? '',
      ttsAutoModel: selectedTts.auto,
      ttsModels: catalog.ttsModels.map(viewOf),
      ttsDownloads: catalog.ttsDownloads,
      languages: selected.active?.languages ?? [],
      backends,
      activeBackend,
      manager: managerInfoToView(manager),
      downloads,
      download,
      modelsRootFreeBytes: this.freeSpaceFor(settings),
      modelsRootResolved: effectiveModelsRoot(settings),
      ready: setupIssue === 'none',
      setupIssue,
    }
  }

  private invalidateCaches(): void {
    this.probeCache = undefined
    this.catalogCache = undefined
    this.managerCache = undefined
    this.detectionCache = undefined
  }

  /**
   * Drop probe caches after a volatile configuration write, and stop any
   * warm persistent server: a saved change may alter the program, model,
   * backend, or the mode itself, and the next dictation must start the
   * exact configuration then in effect.
   */
  refresh(): void {
    this.invalidateCaches()
    void this.audioServer.stop().catch(() => { /* stopping is best-effort on unload races */ })
  }

  /** Validate and transcribe one WAV recording. Only one dictation runs at a time. */
  async transcribe(audio: Uint8Array, signal?: AbortSignal): Promise<string> {
    if (this.dictating) throw new VoiceCliError('busy')
    this.dictating = true
    try {
      if (this.lifetime.signal.aborted) throw new VoiceCliError('cancelled')
      if (signal?.aborted) throw new VoiceCliError('cancelled')
      const settings = this.options.getSettings()
      const validated = validateWav(audio, normalizeMaxDurationSeconds(settings.maxDurationSeconds))
      const probe = await this.probeFor(settings.cliPath, false)
      if (probe.state === 'not-configured') throw new VoiceCliError('not-configured')
      if (probe.state === 'missing') throw new VoiceCliError('cli-missing')
      if (probe.state !== 'ready') throw new VoiceCliError('cli-failed', 'audio.cpp CLI could not be probed')
      const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, false)
      if (catalog.specsDir === undefined) throw new VoiceCliError('catalog-missing')
      const selected = this.resolveSelectedModel(settings, catalog)
      if (selected.active === undefined) throw new VoiceCliError('model-missing')
      const backend = resolveBackend(probe, settings.backend)
      if (!backend.ok) throw new VoiceCliError('backend-unavailable')
      const language = settings.language === ''
        || settings.language === 'auto'
        || !selected.active.acceptsLanguage
        || (selected.active.languages.length > 0 && !selected.active.languages.includes(settings.language))
        ? ''
        : settings.language
      const combinedSignal = signal === undefined
        ? this.lifetime.signal
        : AbortSignal.any([signal, this.lifetime.signal])
      // Optional silence trim: with the silence stop enabled and a speech-
      // detection model installed, drop leading/trailing silence before
      // recognition. Detection is advisory only — any failure (or no
      // detected speech) transcribes the recording exactly as uploaded,
      // and a caller cancellation still cancels.
      let uploadAudio: Uint8Array = audio
      if (normalizeSilenceStopSeconds(settings.silenceStopSeconds) > 0) {
        const vadModel = chooseVadModel(catalog.vadModels)
        if (vadModel !== undefined) {
          try {
            const segments = await (this.options.detectSpeech ?? detectSpeechWithCli)({
              cliPath: settings.cliPath,
              modelPath: vadModel.path,
              family: vadModel.family,
              ...(vadModel.entryDeclaredBySpec ? { modelSpecDir: catalog.specsDir } : {}),
              backendArgs: backend.args,
              audio,
              signal: combinedSignal,
              timeoutMs: vadDetectionTimeoutMs(validated.durationSeconds),
              tempBase: this.options.tempBase,
            })
            uploadAudio = trimWavToSpeech(audio, segments)
            if (uploadAudio !== audio) {
              console.log(`[dsh-plugin-voice-cli] silence trim: ${segments.length} speech segment(s), ${audio.byteLength} -> ${uploadAudio.byteLength} bytes before transcription`)
            }
          } catch (error) {
            if (combinedSignal.aborted) throw new VoiceCliError('cancelled')
            const detail = error instanceof Error ? error.message : String(error)
            console.warn(`[dsh-plugin-voice-cli] speech detection failed; transcribing the recording untrimmed: ${detail.slice(-2000)}`)
          }
        }
      }
      const run = this.options.transcribe ?? transcribeWithCli
      const request: TranscribeRequest = {
        cliPath: settings.cliPath,
        modelPath: selected.active.path,
        family: selected.active.family,
        // Packages whose spec declares the entry file explicitly ship GGUFs
        // without an embedded model spec; the runtime needs the catalog
        // folder passed explicitly for those (see catalog.ts).
        ...(selected.active.entryDeclaredBySpec
          ? { modelSpecDir: catalog.specsDir }
          : {}),
        backendArgs: backend.args,
        language,
        audio: uploadAudio,
        signal: combinedSignal,
        timeoutMs: transcriptionTimeoutMs(validated.durationSeconds),
        tempBase: this.options.tempBase,
      }
      // Optional persistent server: reuse the warm audiocpp_server child,
      // and fall back to the one-shot CLI on any server failure. A caller
      // cancellation is not a failure and never falls back.
      if (normalizePersistentServer(settings.persistentServer) === 'on') {
        try {
          return await this.audioServer.transcribe({
            ...request,
            idleUnloadMs: normalizeIdleUnloadMs(settings.idleUnloadMs),
          })
        } catch (error) {
          if (error instanceof VoiceCliError) throw error
          if (combinedSignal.aborted) throw new VoiceCliError('cancelled')
          const detail = error instanceof AudioServerError
            ? error.technical
            : error instanceof Error
              ? error.message
              : String(error)
          console.warn(`[dsh-plugin-voice-cli] persistent server failed; falling back to one-shot transcription: ${detail.slice(-2000)}`)
        }
      }
      return await run(request)
    } catch (error) {
      if (error instanceof VoiceCliError) {
        if (error.technical !== undefined) {
          console.warn(`[dsh-plugin-voice-cli] transcription failed (${error.code}): ${error.technical}`)
        }
        throw error
      }
      const detail = error instanceof Error ? error.message : String(error)
      console.warn(`[dsh-plugin-voice-cli] transcription failed unexpectedly: ${detail}`)
      throw new VoiceCliError('cli-failed', 'transcription failed', detail)
    } finally {
      this.dictating = false
    }
  }

  /**
   * Synthesize one text locally with the selected reading voice and return
   * WAV bytes for the browser to play. One-shot CLI only: the persistent
   * audiocpp_server session is pinned to the ASR model/task for dictation,
   * so read-aloud pays a model load per request (a few seconds) instead of
   * competing with dictation for the warm server. Only one synthesis runs
   * at a time; a caller cancellation cancels the CLI child and is never
   * reported as a failure. No network is touched: the text goes to the
   * local CLI as a single argv entry and the audio comes back from its
   * temporary output file.
   */
  async speak(text: string, signal?: AbortSignal): Promise<Uint8Array> {
    if (this.speaking) throw new VoiceCliError('busy')
    this.speaking = true
    try {
      if (this.lifetime.signal.aborted) throw new VoiceCliError('cancelled')
      if (signal?.aborted) throw new VoiceCliError('cancelled')
      const trimmed = sanitizeTtsText(text.trim())
      if (trimmed === '') throw new VoiceCliError('empty')
      if (trimmed.length > MAX_TTS_TEXT_CHARS) throw new VoiceCliError('text-too-long')
      const speakText = trimmed
      const settings = this.options.getSettings()
      const probe = await this.probeFor(settings.cliPath, false)
      if (probe.state === 'not-configured') throw new VoiceCliError('not-configured')
      if (probe.state === 'missing') throw new VoiceCliError('cli-missing')
      if (probe.state !== 'ready') throw new VoiceCliError('cli-failed', 'audio.cpp CLI could not be probed')
      const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, false)
      if (catalog.specsDir === undefined) throw new VoiceCliError('catalog-missing')
      const selected = this.resolveSelectedTtsModel(settings, catalog)
      if (selected.active === undefined) throw new VoiceCliError('model-missing')
      const backend = resolveBackend(probe, settings.backend)
      if (!backend.ok) throw new VoiceCliError('backend-unavailable')
      // Only a voice the selected model's spec declares is ever passed;
      // anything else (a stale setting from another model) falls back to
      // the model's own default voice instead of failing the synthesis.
      const voiceId = settings.ttsVoice !== '' && selected.active.voices.includes(settings.ttsVoice)
        ? settings.ttsVoice
        : ''
      // An explicit reading language outside the model's declared
      // languages is ignored, like the ASR language resolution: the
      // voice/model default decides instead of erroring out.
      const language = settings.ttsLanguage === ''
        || settings.ttsLanguage === 'auto'
        || (selected.active.languages.length > 0 && !selected.active.languages.includes(settings.ttsLanguage))
        ? ''
        : settings.ttsLanguage
      const combinedSignal = signal === undefined
        ? this.lifetime.signal
        : AbortSignal.any([signal, this.lifetime.signal])
      const run = this.options.synthesize ?? synthesizeWithCli
      const requestBase = {
        cliPath: settings.cliPath,
        modelPath: selected.active.path,
        family: selected.active.family,
        ...(selected.active.entryDeclaredBySpec
          ? { modelSpecDir: catalog.specsDir }
          : {}),
        backendArgs: backend.args,
        language,
        signal: combinedSignal,
        tempBase: this.options.tempBase,
      }
      const attempt = async (attemptText: string, attemptVoiceId: string): Promise<Uint8Array> =>
        run({
          ...requestBase,
          text: attemptText,
          voiceId: attemptVoiceId,
          timeoutMs: synthesisTimeoutMs(attemptText.length),
        })
      try {
        return await attempt(speakText, voiceId)
      } catch (firstError) {
        if (!(firstError instanceof VoiceCliError) || firstError.code !== 'cli-failed') throw firstError
        let currentError: VoiceCliError = firstError
        let effectiveVoiceId = voiceId
        // A voice id the binary rejects (spec catalogs and binaries can be
        // different releases): retry once with the model default voice
        // instead of failing the reading outright.
        if (effectiveVoiceId !== '' && /voice/i.test(firstError.technical ?? '')) {
          try {
            return await attempt(speakText, '')
          } catch (retryError) {
            if (!(retryError instanceof VoiceCliError) || retryError.code !== 'cli-failed') throw retryError
            currentError = retryError
            effectiveVoiceId = ''
          }
        }
        // Long-text limits differ per model (KittenTTS refuses long inputs
        // outright): retry sentence-chunked and join the WAV segments.
        if (speakText.length > TTS_CHUNK_MAX_CHARS) {
          try {
            const pieces = splitTtsChunks(speakText)
            const segments: Uint8Array[] = []
            for (const piece of pieces) {
              segments.push(await attempt(piece, effectiveVoiceId))
            }
            const joined = concatWavAudio(segments)
            if (joined.byteLength > MAX_TTS_AUDIO_BYTES) {
              throw new VoiceCliError('cli-failed', 'speech synthesis produced unexpectedly large audio')
            }
            return joined
          } catch {
            throw currentError
          }
        }
        throw currentError
      }
    } catch (error) {
      if (error instanceof VoiceCliError) {
        if (error.technical !== undefined) {
          console.warn(`[dsh-plugin-voice-cli] speech synthesis failed (${error.code}): ${error.technical}`)
        }
        throw error
      }
      const detail = error instanceof Error ? error.message : String(error)
      console.warn(`[dsh-plugin-voice-cli] speech synthesis failed unexpectedly: ${detail}`)
      throw new VoiceCliError('cli-failed', 'speech synthesis failed', detail)
    } finally {
      this.speaking = false
    }
  }

  /** Start installing one downloadable package from the current catalog. */
  async startDownload(packageId: string): Promise<DownloadStartResult> {
    if (this.downloadManager.isRunning()) return { ok: false, error: 'busy' }
    const settings = this.options.getSettings()
    const probe = await this.probeFor(settings.cliPath, false)
    const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, false)
    // ASR, speech-detection, and reading-voice downloads share the manager
    // flow; a package id resolves against its own list, never another picker.
    const target = catalog.downloads.find(option => option.id === packageId)
      ?? catalog.vadDownloads.find(option => option.id === packageId)
      ?? catalog.ttsDownloads.find(option => option.id === packageId)
    if (target === undefined) throw new VoiceCliError('unknown-package')
    if (catalog.specsDir === undefined) throw new VoiceCliError('download-unavailable')
    const manager = await this.managerFor(settings, probe, catalog, true)
    const launchable = manager.state === 'ready' && (
      (manager.kind === 'native' && manager.nativePath !== undefined && manager.nativePath !== '')
      || (manager.kind === 'python' && manager.python !== undefined && manager.scriptPath !== undefined)
    )
    if (!launchable) {
      throw new VoiceCliError('download-unavailable')
    }
    const modelsRoot = effectiveModelsRoot(settings)
    if (modelsRoot === '') throw new VoiceCliError('download-unavailable')
    // Refuse before spawning the manager when the size the catalog
    // announces for this package does not fit where models are stored.
    if (target.sizeBytes !== null) {
      const freeBytes = this.freeSpaceFor(settings)
      if (freeBytes !== null && target.sizeBytes > freeBytes) {
        throw new VoiceCliError(
          'insufficient-disk-space',
          'not enough free space where models are stored',
          `package ${packageId} needs about ${target.sizeBytes} bytes, ${freeBytes} free on the models volume`,
        )
      }
    }
    const cliDir = settings.cliPath === '' ? '' : dirname(resolve(settings.cliPath))
    // Installing model files must not race a warm server that may hold the
    // same checkpoint open; the next dictation starts a fresh server.
    this.audioServer.stopNow()
    const result = this.downloadManager.start({
      kind: manager.kind as ManagerKind,
      python: manager.python,
      scriptPath: manager.scriptPath,
      nativePath: manager.nativePath,
      specsDir: catalog.specsDir,
      modelsRoot,
      cliDir,
      packageId,
      label: target.label,
    })
    if (!result.ok) {
      return result.error === 'busy'
        ? { ok: false, error: 'busy' }
        : { ok: false, error: 'spawn-failed' }
    }
    return { ok: true }
  }

  cancelDownload(): boolean {
    return this.downloadManager.cancel()
  }

  /**
   * Remove one installed package's files from the models folder. The model
   * must be installed right now (resolved Host-side from the catalog, never
   * from a client path) and must not be the explicitly selected model:
   * switching the selection back to Automatic first is what unblocks it.
   * Removing the model Automatic would have picked is allowed; the next
   * status simply picks another one or none. Returns the bytes freed.
   */
  removeInstalledModel(modelId: string): number {
    if (this.downloadManager.isRunning()) throw new VoiceCliError('download-busy')
    if (this.dictating || this.speaking) throw new VoiceCliError('busy')
    const settings = this.options.getSettings()
    const catalog = this.catalogFor(settings.cliPath, settings.modelsRoot, false)
    const model = catalog.models.find(option => option.id === modelId)
      ?? catalog.ttsModels.find(option => option.id === modelId)
    if (model === undefined) throw new VoiceCliError('unknown-package')
    if (settings.model === modelId || settings.ttsModel === modelId) {
      throw new VoiceCliError('model-active', 'the selected model cannot be removed')
    }
    // A warm server may hold the removed checkpoint open; stop it first so
    // the delete below is not refused by the operating system.
    this.audioServer.stopNow()
    const modelsRoot = effectiveModelsRoot(settings)
    if (modelsRoot === '') throw new VoiceCliError('model-missing')
    let freed: number
    try {
      freed = deleteInstalledPackageFiles(modelsRoot, model)
    } catch (error) {
      if (error instanceof VoiceCliError) throw error
      const detail = error instanceof Error ? error.message : String(error)
      throw new VoiceCliError('internal', 'could not remove the installed model', detail)
    }
    // The installed-model scan must not keep serving the removed package.
    this.catalogCache = undefined
    return freed
  }

  isDownloading(): boolean {
    return this.downloadManager.isRunning()
  }

  /** Stop background work when the Host plugin unloads. */
  dispose(): void {
    this.lifetime.abort()
    this.audioServer.dispose()
    this.downloadManager.dispose()
    this.invalidateCaches()
  }
}
