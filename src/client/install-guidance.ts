/**
 * Guided-installation session prompts offered from the settings page when a
 * prerequisite is missing (Python 3 for model downloads, or the audio.cpp
 * program itself).
 *
 * The plugin never runs an installer itself: clicking a guided-install
 * button opens a new DSH session with the prompt below as an unsent draft
 * (see `startGuidedSession` in index.ts), so the user reviews and sends it,
 * and every install action then follows the normal DSH permission prompts.
 * When no session opener is available, the same prompt is offered as
 * copyable text instead — there is never a dead button.
 *
 * Prompt text stays in English on purpose: it is an instruction to the
 * agent, which answers in the user's language, and the commands, asset
 * names and URLs must stay exact. Only official channels are ever named:
 * python.org, the OS package managers, and the audio.cpp GitHub releases.
 */

/** Operating system the guided prompt is adapted to. */
export type GuidedInstallOs = 'windows' | 'macos' | 'linux' | 'unknown'

/** Which missing prerequisite a guided-install prompt covers. */
export type GuidedInstallTopic = 'python' | 'audio-cpp'

/**
 * Classify an operating system from a `navigator.platform`-like string,
 * falling back to the user agent. `darwin` is checked first because it
 * contains the substring `win`.
 */
export function detectClientOs(platform: string, userAgent: string): GuidedInstallOs {
  const classify = (value: string): GuidedInstallOs | undefined => {
    const normalized = value.toLowerCase()
    if (normalized.includes('darwin')) return 'macos'
    if (normalized.includes('win')) return 'windows'
    if (normalized.includes('mac') || normalized.includes('iphone')
      || normalized.includes('ipad') || normalized.includes('ipod')) return 'macos'
    if (normalized.includes('linux') || normalized.includes('android')
      || normalized.includes('cros')) return 'linux'
    return undefined
  }
  return classify(platform) ?? classify(userAgent) ?? 'unknown'
}

/** Minimal navigator shape read for OS detection; the global one is used by default. */
export interface ClientOsNavigatorLike {
  platform?: string
  userAgent?: string
  userAgentData?: { platform?: string }
}

/**
 * Detect the OS of the machine running this page. In the usual local setup
 * that is also the machine DSH and the opened session run on; the prompts
 * still ask the agent to confirm the OS before installing anything.
 */
export function clientOsFromNavigator(nav?: ClientOsNavigatorLike | null): GuidedInstallOs {
  const source = nav ?? (typeof navigator !== 'undefined' ? navigator : undefined)
  if (source === undefined) return 'unknown'
  const like: ClientOsNavigatorLike = source
  const platform = like.userAgentData?.platform ?? like.platform ?? ''
  return detectClientOs(platform, like.userAgent ?? '')
}

const PYTHON_ORG_URL = 'https://www.python.org/downloads/'
const AUDIO_CPP_LATEST_RELEASE_URL = 'https://github.com/0xShug0/audio.cpp/releases/latest'

/** Shared supervised-work framing every guided prompt opens with. */
function supervisedIntro(what: string): string[] {
  return [
    `Help me install ${what} on this computer.`,
    '',
    'Please work step by step:',
    '- Explain each step in plain language, in my language.',
    '- First check your access level: installing software needs a session with full access (danger-full-access). A restricted session cannot write outside this workspace or run system installers and would get stuck — if you do not have full access, stop before starting and tell me to reopen this in a new full-access session instead of working around the restriction.',
    '- Ask me to confirm before you run anything that installs software, needs administrator rights, or changes system settings. My sending this message is not yet that confirmation.',
    '- Use only the official sources named below; do not download installers or binaries from anywhere else.',
  ]
}

function pythonPromptForOs(os: GuidedInstallOs): string[] {
  const lines: string[] = []
  if (os === 'windows') {
    lines.push(
      '1. First check what already works: run `py --version`, `python --version` and `python3 --version`. If one of them prints a Python 3.x version, tell me Python is already usable and stop — do not install anything. (A `python3` that only opens the Microsoft Store does not count.)',
      '2. If none works, install Python 3.13 from an official source: either run `winget install --id Python.Python.3.13 -e`, or use the official installer from ' + PYTHON_ORG_URL + '.',
      '3. If you use the python.org installer, make sure "Add python.exe to PATH" is ticked (and the py launcher is installed), so Voice CLI can find Python by name.',
      '4. Verify: open a fresh terminal and run `py --version` and `python --version` — both should print a Python 3.x version. If the new PATH is not picked up yet, tell me a new terminal (and possibly a DSH restart) is needed.',
    )
  } else if (os === 'macos') {
    lines.push(
      '1. First check what already works: run `python3 --version`. If it prints a Python 3.x version, tell me Python is already usable and stop — do not install anything.',
      '2. If none works, install Python 3 from an official source: run `brew install python` if Homebrew is available, otherwise use the official macOS installer from ' + PYTHON_ORG_URL + '. If macOS offers to install the Command Line Tools, accept that first.',
      '3. Verify in a fresh terminal: `python3 --version` prints a Python 3.x version (for Homebrew, also `python3` from the Homebrew prefix).',
    )
  } else if (os === 'linux') {
    lines.push(
      '1. First check what already works: run `python3 --version`. If it prints a Python 3.x version, tell me Python is already usable and stop — do not install anything.',
      '2. If none works, install your distribution\'s Python 3 package: on Debian/Ubuntu `sudo apt install python3`, on Fedora `sudo dnf install python3`, on Arch `sudo pacman -S python`. Tell me which one applies to this machine and confirm with me before the sudo command.',
      '3. Verify in a fresh terminal: `python3 --version` prints a Python 3.x version.',
    )
  } else {
    lines.push(
      '1. First confirm the operating system and shell of this machine, then check what already works (`python3 --version`, and on Windows also `py --version` and `python --version`). If a Python 3.x version answers, tell me Python is already usable and stop.',
      '2. If none works, use the official route for this OS: Windows — `winget install --id Python.Python.3.13 -e` or the installer from ' + PYTHON_ORG_URL + ' with "Add python.exe to PATH" ticked; macOS — `brew install python` or the installer from ' + PYTHON_ORG_URL + '; Linux — the distribution\'s Python 3 package (`sudo apt install python3` on Debian/Ubuntu, `sudo dnf install python3` on Fedora, `sudo pacman -S python` on Arch).',
      '3. Verify in a fresh terminal that `python3 --version` (and `py --version` on Windows) prints a Python 3.x version.',
    )
  }
  lines.push(
    '',
    'When Python 3 answers --version, finish by asking me in plain language whether I want you to go ahead and apply the Python path to the Voice CLI plugin settings for me, so the setup is fully done. If I confirm, save it into my DSH web profile\'s saved settings for this plugin (only that one path value, and only when PATH probing alone would not find Python), then confirm in plain words that it is saved — never show me file paths, key names, or config formats. Tell me to reopen the Voice CLI settings page to confirm model downloads are ready (restarting DSH if the page still cannot find Python). If I decline, just tell me to go back to the Voice CLI plugin settings page in DSH: model downloads there find Python automatically, and the Advanced field "Python for downloads" takes the full path. Never change any other setting.',
  )
  return lines
}

function audioCppPromptForOs(os: GuidedInstallOs): string[] {
  const lines: string[] = []
  lines.push(
    'Voice CLI (a DSH plugin) needs the audio.cpp program, `audiocpp_cli`, to transcribe speech locally.',
    '',
  )
  if (os === 'windows') {
    lines.push(
      '1. Confirm this is Windows x64, and ask me whether I want the simplest CPU build or CUDA support for an NVIDIA GPU.',
      `2. Download only from the official latest release: ${AUDIO_CPP_LATEST_RELEASE_URL}. Choose the asset named like \`audio-v…-bin-windows-x64-cpu-portable.zip\` for CPU. For CUDA, download both \`audio-v…-bin-windows-x64-cuda12.4.zip\` and \`audio-v…-cudart-windows-x64-cuda12.4.zip\`. Skip every asset with \`lib\` in its name: those are developer libraries, not the program.`,
      '3. Ask me where to unpack the archive (suggest a new folder in my home folder, for example `audio.cpp` beside my user profile). Unpack the whole archive and keep its folders beside the program — `model_specs` and the other folders must stay next to `audiocpp_cli.exe`. For CUDA, unpack both archives into the same folder.',
      '4. Verify: run the unpacked `audiocpp_cli.exe --version` and show me it prints a version.',
    )
  } else if (os === 'macos') {
    lines.push(
      '1. Confirm whether this Mac is Apple silicon or Intel.',
      `2. Download only from the official latest release: ${AUDIO_CPP_LATEST_RELEASE_URL}. Choose \`audio-v…-bin-macos-arm64-metal.tar.gz\` for Apple silicon or \`audio-v…-bin-macos-x64-cpu.tar.gz\` for Intel. Skip every asset with \`lib\` in its name: those are developer libraries, not the program. (Homebrew users can instead run \`brew install audio-cpp\`; Voice CLI resolves that install too — only do this if I already use Homebrew.)`,
      '3. Ask me where to unpack the archive (suggest a new folder in my home folder). Extract it keeping its folders beside the program — `model_specs` and the other folders must stay next to `audiocpp_cli`. If macOS blocks the program as unidentified, tell me; do not silently strip quarantine attributes.',
      '4. Verify: run the unpacked `audiocpp_cli --version` and show me it prints a version.',
    )
  } else if (os === 'linux') {
    lines.push(
      '1. Confirm this is Linux x64.',
      `2. Download only from the official latest release: ${AUDIO_CPP_LATEST_RELEASE_URL}. Choose the asset named like \`audio-v…-bin-ubuntu-x64-cpu-portable.tar.gz\`. Skip every asset with \`lib\` in its name: those are developer libraries, not the program.`,
      '3. Ask me where to unpack the archive (suggest a new folder in my home folder). Extract it keeping its folders beside the program — `model_specs` and the other folders must stay next to `audiocpp_cli`. Make `audiocpp_cli` executable (`chmod +x`) only if it is not already.',
      '4. Verify: run the unpacked `audiocpp_cli --version` and show me it prints a version.',
    )
  } else {
    lines.push(
      '1. First confirm the operating system and CPU architecture of this machine.',
      `2. Download only from the official latest release: ${AUDIO_CPP_LATEST_RELEASE_URL}. Pick the asset matching this OS: Windows x64 — \`audio-v…-bin-windows-x64-cpu-portable.zip\` (for CUDA also \`audio-v…-cudart-windows-x64-cuda12.4.zip\` into the same folder; ask me first whether I want CUDA); macOS Apple silicon — \`audio-v…-bin-macos-arm64-metal.tar.gz\`; macOS Intel — \`audio-v…-bin-macos-x64-cpu.tar.gz\`; Linux x64 — \`audio-v…-bin-ubuntu-x64-cpu-portable.tar.gz\`. Skip every asset with \`lib\` in its name: those are developer libraries, not the program.`,
      '3. Ask me where to unpack the archive (suggest a new folder in my home folder). Extract it keeping its folders beside the program — `model_specs` and the other folders must stay next to `audiocpp_cli` (`.exe` on Windows).',
      '4. Verify: run the unpacked `audiocpp_cli --version` (`.exe` on Windows) and show me it prints a version.',
    )
  }
  lines.push(
    '',
    'When the version check passes, finish by asking me in plain language whether I want you to go ahead and apply the installed program path to the Voice CLI plugin settings for me, so the setup is fully done. If I confirm, save it into my DSH web profile\'s saved settings for this plugin (only that one path value: the full path of `audiocpp_cli.exe` on Windows, `audiocpp_cli` otherwise), then confirm in plain words that it is saved — never show me file paths, key names, or config formats. Tell me to reopen the Voice CLI settings page to confirm it reports the program ready (restarting DSH if it still shows the program missing). If I decline, give me that full path and tell me to paste it into the Voice CLI plugin settings page in DSH, in the "audio.cpp program" field — or to use "Choose program…" there. If the folder holding the program is on the PATH, "Detect automatically" in the settings finds it on its own (on macOS and Linux the settings also look in the usual program folders such as `~/.local/bin`). Never change any other setting.',
  )
  return lines
}

/**
 * Build the supervised-install prompt for one missing prerequisite and OS.
 * Unknown-OS prompts tell the agent to confirm the OS first and cover every
 * official route, so the same text is safe wherever it is pasted.
 */
export function buildGuidedInstallPrompt(topic: GuidedInstallTopic, os: GuidedInstallOs): string {
  const what = topic === 'python'
    ? 'Python 3, which the Voice CLI plugin in DSH needs to download speech models'
    : 'audio.cpp, which the Voice CLI plugin in DSH needs for local speech recognition'
  const body = topic === 'python' ? pythonPromptForOs(os) : audioCppPromptForOs(os)
  return [...supervisedIntro(what), '', ...body].join('\n')
}
