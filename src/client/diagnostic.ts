/**
 * The copyable diagnostic assembled for bug reports.
 *
 * Everything below is read from the status the Host already computed for the
 * settings page — the configured program path and the version its probe
 * detected, the model catalog coverage, the resolved manager and Python
 * probes, and the models folder actually in use. No new probe runs and
 * nothing about recordings or transcriptions is ever included: only plugin
 * state (including the persistent-server mode and its current state) and
 * its prerequisites, in the user's language, so the person sharing
 * the report can read the preview and check the paths before pasting it.
 */
import { PLUGIN_VERSION, normalizeAutoReadAssistantReplies, normalizeAutoReadAfterInsert, normalizeReadAloudScope, normalizeSilenceStopSeconds, type BackendView, type ReadAloudScope, type VoiceCliStatus } from '../protocol.ts'
import type { Translate } from './VoiceButton.tsx'

function backendLabel(backend: BackendView): string {
  return backend.deviceName === '' ? backend.label : `${backend.label} (${backend.deviceName})`
}

function managerLine(status: VoiceCliStatus, t: Translate): string {
  const manager = status.manager
  const none = t('settings.diagnosticNone')
  const path = manager.path === undefined || manager.path === '' ? none : manager.path
  if (manager.reason === 'no-catalog') return t('settings.diagnosticManagerNoCatalog')
  if (manager.state === 'ready') {
    if (manager.kind === 'native') return t('settings.diagnosticManagerNativeReady', { path })
    if (manager.kind === 'python') {
      return t('settings.diagnosticManagerPythonReady', {
        path,
        python: manager.pythonPath === undefined || manager.pythonPath === '' ? none : manager.pythonPath,
        version: manager.pythonVersion === undefined || manager.pythonVersion === '' ? none : manager.pythonVersion,
      })
    }
    return t('settings.diagnosticManagerReady')
  }
  if (manager.reason === 'python-missing') return t('settings.diagnosticManagerPythonMissing', { path })
  if (manager.kind === 'native' && manager.path !== undefined && manager.path !== '') {
    return t('settings.diagnosticManagerNativeMissing', { path })
  }
  if (manager.kind === 'python' && manager.path !== undefined && manager.path !== '') {
    return t('settings.diagnosticManagerScriptMissing', { path })
  }
  return t('settings.diagnosticManagerUnavailable')
}

function setupIssueText(status: VoiceCliStatus, t: Translate): string {
  switch (status.setupIssue) {
    case 'cli':
      if (status.cli.state === 'missing') return t('settings.cliMissing')
      if (status.cli.state === 'error') return t('settings.cliError')
      return t('settings.cliNotConfigured')
    case 'catalog':
      return t('settings.catalogMissing')
    case 'model':
      return status.settings.model !== '' && status.models.length > 0 && status.modelId === ''
        ? t('settings.diagnosticIssueModelMissing')
        : t('settings.diagnosticIssueModelNone')
    case 'backend':
      return t('settings.backendUnavailable')
    default:
      return t('settings.diagnosticIssueNone')
  }
}

/** Build the one-block diagnostic from a fetched status. Pure: no I/O, no new probes. */
export function buildDiagnosticReport(status: VoiceCliStatus, t: Translate): string {
  const none = t('settings.diagnosticNone')
  const lines: string[] = [
    t('settings.diagnosticHeading'),
    t('settings.diagnosticPlugin', { version: status.pluginVersion !== '' ? status.pluginVersion : PLUGIN_VERSION }),
    t('settings.diagnosticCliPath', {
      value: status.settings.cliPath !== '' ? status.settings.cliPath : none,
    }),
  ]
  if (status.cli.state === 'ready') {
    lines.push(t('settings.cliFound', { version: status.cli.version ?? '' }))
  } else if (status.cli.state === 'missing') {
    lines.push(t('settings.cliMissing'))
  } else if (status.cli.state === 'error') {
    lines.push(status.cli.error === undefined ? t('settings.cliError') : `${t('settings.cliError')} (${status.cli.error})`)
  } else {
    lines.push(t('settings.cliNotConfigured'))
  }
  if (status.detectedCli !== undefined) {
    lines.push(t('settings.diagnosticCliDetected', { path: status.detectedCli.path, version: status.detectedCli.version }))
  }
  const backends = status.backends.map(backendLabel).join(', ')
  lines.push(t('settings.diagnosticBackends', { value: backends === '' ? none : backends }))
  lines.push(t('settings.diagnosticActiveBackend', {
    value: status.activeBackend === null ? none : backendLabel(status.activeBackend),
  }))
  lines.push(t('settings.diagnosticCatalog', {
    value: status.catalog.state === 'ready' ? t('settings.diagnosticFound') : t('settings.diagnosticNotFound'),
  }))
  lines.push(t('settings.diagnosticModels', {
    installed: status.models.length,
    downloadable: status.downloads.length,
  }))
  if (status.modelId === '') {
    lines.push(t('settings.diagnosticModel', { value: none }))
  } else {
    const label = status.models.find(model => model.id === status.modelId)?.label ?? status.modelId
    lines.push(status.autoModel
      ? t('settings.diagnosticModelAuto', { model: label })
      : t('settings.diagnosticModelNamed', { model: label }))
  }
  if (status.modelsRootResolved === '') {
    lines.push(t('settings.diagnosticModelsFolder', { value: none }))
  } else if (status.settings.modelsRoot === '') {
    // Resolved beside the program rather than configured explicitly — say so,
    // so support can tell a wrong explicit folder from the default one.
    lines.push(t('settings.diagnosticModelsFolderDefault', { value: status.modelsRootResolved }))
  } else {
    lines.push(t('settings.diagnosticModelsFolder', { value: status.modelsRootResolved }))
  }
  const serverKey = {
    off: 'settings.diagnosticServerOff',
    stopped: 'settings.diagnosticServerStopped',
    starting: 'settings.diagnosticServerStarting',
    ready: 'settings.diagnosticServerReady',
    failed: 'settings.diagnosticServerFailed',
  }[status.server.state]
  lines.push(t('settings.diagnosticServer', { value: t(serverKey) }))
  const silenceSeconds = normalizeSilenceStopSeconds(status.silenceStopSeconds)
  const silenceKey = silenceSeconds === 0
    ? 'settings.silenceStopOff'
    : silenceSeconds === 1
      ? 'settings.silenceStop1Second'
      : `settings.silenceStop${silenceSeconds}Seconds`
  lines.push(t('settings.diagnosticSilenceStop', { value: t(silenceKey) }))
  if (status.vadModelId === '') {
    lines.push(t('settings.diagnosticVadModel', { value: none }))
  } else {
    const vadLabel = status.vadDownloads.find(model => model.id === status.vadModelId)?.label ?? status.vadModelId
    lines.push(t('settings.diagnosticVadModel', { value: vadLabel }))
  }
  lines.push(t('settings.diagnosticTtsModels', {
    installed: status.ttsModels.length,
    downloadable: status.ttsDownloads.length,
  }))
  if (status.ttsModelId === '') {
    lines.push(t('settings.diagnosticTtsModel', { value: none }))
  } else {
    const ttsLabel = status.ttsModels.find(model => model.id === status.ttsModelId)?.label ?? status.ttsModelId
    lines.push(status.ttsAutoModel
      ? t('settings.diagnosticTtsModelAuto', { model: ttsLabel })
      : t('settings.diagnosticTtsModelNamed', { model: ttsLabel }))
  }
  lines.push(t('settings.diagnosticAutoReadAfterInsert', {
    value: t(normalizeAutoReadAfterInsert(status.settings.autoReadAfterInsert) === 'on'
      ? 'settings.persistentServerOn'
      : 'settings.persistentServerOff'),
  }))
  lines.push(t('settings.diagnosticAutoReadAssistantReplies', {
    value: t(normalizeAutoReadAssistantReplies(status.settings.autoReadAssistantReplies) === 'on'
      ? 'settings.persistentServerOn'
      : 'settings.persistentServerOff'),
  }))
  const scopeLabels: Record<ReadAloudScope, string> = {
    both: 'settings.readingScopeBoth',
    draft: 'settings.readingScopeDraft',
    assistant: 'settings.readingScopeAssistant',
  }
  lines.push(t('settings.diagnosticReadingScope', {
    value: t(scopeLabels[normalizeReadAloudScope(status.settings.readAloudScope)]),
  }))
  lines.push(managerLine(status, t))
  lines.push(t('settings.diagnosticSetupIssue', { value: setupIssueText(status, t) }))
  return lines.join('\n')
}
