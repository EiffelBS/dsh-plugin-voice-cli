import { describe, expect, it } from 'vitest'
import {
  buildGuidedInstallPrompt,
  clientOsFromNavigator,
  detectClientOs,
} from '../src/client/install-guidance.ts'

describe('detectClientOs', () => {
  it('classifies from the platform string first', () => {
    expect(detectClientOs('Win32', '')).toBe('windows')
    expect(detectClientOs('MacIntel', '')).toBe('macos')
    expect(detectClientOs('Linux x86_64', '')).toBe('linux')
    // Node-style platform names, including darwin (contains "win").
    expect(detectClientOs('darwin', '')).toBe('macos')
    expect(detectClientOs('win32', '')).toBe('windows')
    expect(detectClientOs('linux', '')).toBe('linux')
  })

  it('falls back to the user agent and then to unknown', () => {
    expect(detectClientOs('', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows')
    expect(detectClientOs('', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('macos')
    expect(detectClientOs('', 'Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux')
    expect(detectClientOs('', 'Mozilla/5.0 (compatible; SomeBot/1.0)')).toBe('unknown')
    expect(detectClientOs('', '')).toBe('unknown')
  })
})

describe('clientOsFromNavigator', () => {
  it('reads userAgentData platform before the legacy platform', () => {
    expect(clientOsFromNavigator({ platform: 'Linux armv8l', userAgent: '', userAgentData: { platform: 'Windows' } })).toBe('windows')
    expect(clientOsFromNavigator({ platform: 'MacIntel', userAgent: 'Mozilla/5.0' })).toBe('macos')
    expect(clientOsFromNavigator({})).toBe('unknown')
    expect(clientOsFromNavigator(null)).toBe(detectClientOs(navigator.platform, navigator.userAgent))
  })
})

describe('buildGuidedInstallPrompt', () => {
  it('warns upfront that installation needs a full-access session', () => {
    for (const topic of ['python', 'audio-cpp'] as const) {
      const prompt = buildGuidedInstallPrompt(topic, 'windows')
      expect(prompt).toContain('danger-full-access')
      expect(prompt).toContain('restricted session cannot write outside this workspace')
      expect(prompt).toContain('stop before starting')
    }
  })
  it('asks for confirmation before installing and uses only official Python channels', () => {
    const prompt = buildGuidedInstallPrompt('python', 'windows')
    expect(prompt).toContain('Help me install Python 3')
    expect(prompt).toContain('Ask me to confirm before you run anything that installs software')
    expect(prompt).toContain('winget install --id Python.Python.3.13')
    expect(prompt).toContain('https://www.python.org/downloads/')
    expect(prompt).toContain('Add python.exe to PATH')
    expect(prompt).toContain('py --version')
    expect(prompt).toContain('python --version')
    expect(prompt).toContain('Voice CLI plugin settings')
    expect(prompt).toContain('apply the Python path to the Voice CLI plugin settings')
    expect(prompt).toContain('Never change any other setting')
  })

  it('adapts the Python prompt to macOS and Linux routes', () => {
    const mac = buildGuidedInstallPrompt('python', 'macos')
    expect(mac).toContain('brew install python')
    expect(mac).toContain('https://www.python.org/downloads/')
    expect(mac).toContain('python3 --version')
    expect(mac).not.toContain('winget')

    const linux = buildGuidedInstallPrompt('python', 'linux')
    expect(linux).toContain('sudo apt install python3')
    expect(linux).toContain('sudo dnf install python3')
    expect(linux).toContain('python3 --version')
    expect(linux).not.toContain('winget')
    expect(linux).not.toContain('brew install')
  })

  it('covers every official route when the OS is unknown', () => {
    const prompt = buildGuidedInstallPrompt('python', 'unknown')
    expect(prompt).toContain('confirm the operating system')
    expect(prompt).toContain('winget install --id Python.Python.3.13')
    expect(prompt).toContain('brew install python')
    expect(prompt).toContain('sudo apt install python3')
    expect(prompt).toContain('python3 --version')
  })

  it('downloads only the official audio.cpp release assets for Windows', () => {
    const prompt = buildGuidedInstallPrompt('audio-cpp', 'windows')
    expect(prompt).toContain('Help me install audio.cpp')
    expect(prompt).toContain('https://github.com/0xShug0/audio.cpp/releases/latest')
    expect(prompt).toContain('audio-v…-bin-windows-x64-cpu-portable.zip')
    expect(prompt).toContain('audio-v…-bin-windows-x64-cuda12.4.zip')
    expect(prompt).toContain('audio-v…-cudart-windows-x64-cuda12.4.zip')
    expect(prompt).toContain('audiocpp_cli.exe --version')
    expect(prompt).toContain('model_specs')
    expect(prompt).toContain('"audio.cpp program" field')
    expect(prompt).toContain('Detect automatically')
    expect(prompt).toContain('apply the installed program path to the Voice CLI plugin settings')
    expect(prompt).toContain('never show me file paths, key names, or config formats')
    expect(prompt).toContain('Never change any other setting')
  })

  it('adapts the audio.cpp prompt to macOS and Linux assets', () => {
    const mac = buildGuidedInstallPrompt('audio-cpp', 'macos')
    expect(mac).toContain('audio-v…-bin-macos-arm64-metal.tar.gz')
    expect(mac).toContain('audio-v…-bin-macos-x64-cpu.tar.gz')
    expect(mac).toContain('brew install audio-cpp')
    expect(mac).toContain('audiocpp_cli --version')
    expect(mac).not.toContain('cudart')

    const linux = buildGuidedInstallPrompt('audio-cpp', 'linux')
    expect(linux).toContain('audio-v…-bin-ubuntu-x64-cpu-portable.tar.gz')
    expect(linux).toContain('audiocpp_cli --version')
    expect(linux).not.toContain('cudart')
  })

  it('lets the agent save the path only with confirmation, one key at a time', () => {
    for (const os of ['windows', 'macos', 'linux', 'unknown'] as const) {
      const prompt = buildGuidedInstallPrompt('audio-cpp', os)
      expect(prompt, os).toContain('apply the installed program path to the Voice CLI plugin settings')
      expect(prompt, os).toContain('(only that one path value')
      expect(prompt, os).toContain('Never change any other setting')
      expect(prompt, os).toContain('Ask me to confirm before')
      expect(prompt, os).toContain('only from the official latest release')
    }
  })
})
