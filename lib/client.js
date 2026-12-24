window.__ModuleLoader__.load({
	id: "dsh-plugin-voice-cli",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		let react_dom = require("react-dom");
		//#region src/protocol.ts
		/**
		* Wire contract shared by the Host plugin and the browser half.
		* This module is intentionally free of Node and browser APIs.
		*/
		const PACKAGE_NAME = "dsh-plugin-voice-cli";
		const API_PREFIX = "/api/voice-cli";
		/** Plugin version reported in status and in the copyable diagnostic. Kept in step with package.json by test. */
		const PLUGIN_VERSION = "0.3.0";
		/** Recording lengths offered in settings, in seconds (2, 5, and 10 minutes). */
		const RECORDING_DURATION_OPTIONS = [
			120,
			300,
			600
		];
		/** Wire format produced by the browser capture pipeline. */
		const AUDIO_SAMPLE_RATE = 16e3;
		const SETTINGS_KEYS = [
			"cliPath",
			"modelsRoot",
			"model",
			"backend",
			"language",
			"pythonPath",
			"modelManagerPath",
			"maxDurationSeconds",
			"persistentServer",
			"idleUnloadMs",
			"dictationMode",
			"silenceStopSeconds",
			"ttsModel",
			"ttsVoice",
			"ttsLanguage",
			"autoReadAfterInsert",
			"autoReadAssistantReplies",
			"readAloudScope"
		];
		/**
		* Resolve a stored setting (number or numeric string) to one of the offered
		* recording lengths. Anything else — including a missing value — falls back
		* to the two-minute default, so a hand-edited config cannot wedge dictation.
		*/
		function normalizeMaxDurationSeconds(value) {
			const seconds = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
			return RECORDING_DURATION_OPTIONS.includes(seconds) ? seconds : 120;
		}
		/**
		* Resolve a stored persistent-server setting. Only the exact opt-in value
		* 'on' enables the mode; anything else (including a missing value) keeps
		* the historical one-shot behaviour, so an unknown stored string can never
		* start a persistent child process by surprise.
		*/
		function normalizePersistentServer(value) {
			return typeof value === "string" && value.trim() === "on" ? "on" : "off";
		}
		/** Idle-unload delays offered in settings, in milliseconds (never, 1, 5, 10, or 30 minutes). */
		const IDLE_UNLOAD_OPTIONS_MS = [
			0,
			6e4,
			3e5,
			6e5,
			18e5
		];
		/** Default idle unload: ten minutes, so a warm server does not hold its model forever. */
		const DEFAULT_IDLE_UNLOAD_MS = 6e5;
		/**
		* Resolve a stored idle-unload setting (number or numeric string) to one of
		* the offered delays. Anything else — including a missing value — falls
		* back to the ten-minute default, so a hand-edited config cannot wedge the warm
		* server with an arbitrary delay.
		*/
		function normalizeIdleUnloadMs(value) {
			const ms = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
			return IDLE_UNLOAD_OPTIONS_MS.includes(ms) ? ms : DEFAULT_IDLE_UNLOAD_MS;
		}
		/** Canonical values accepted for the dictation shortcut mode setting. */
		const DICTATION_MODE_OPTIONS = ["toggle", "push-to-talk"];
		/**
		* Resolve a stored dictation-mode setting. Only the exact opt-in value
		* 'push-to-talk' enables hold-to-talk; anything else (including a missing
		* value) keeps the historical press-to-toggle behaviour, so an unknown
		* stored string can never change how the shortcut feels by surprise.
		*/
		function normalizeDictationMode(value) {
			return typeof value === "string" && value.trim() === "push-to-talk" ? "push-to-talk" : "toggle";
		}
		/** Silence lengths offered for the automatic stop, in seconds; 0 is off (the default). */
		const SILENCE_STOP_OPTIONS_SECONDS = [
			0,
			1,
			2,
			3,
			5
		];
		/**
		* Resolve a stored silence-stop setting (number or numeric string) to one of
		* the offered lengths. Anything else — including a missing value — falls
		* back to off, so a hand-edited config cannot stop recordings by surprise.
		*/
		function normalizeSilenceStopSeconds(value) {
			const seconds = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : NaN;
			return SILENCE_STOP_OPTIONS_SECONDS.includes(seconds) ? seconds : 0;
		}
		/**
		* Resolve a stored automatic read-after-insert setting. Only the exact
		* opt-in value 'on' enables the automatic reading; anything else
		* (including a missing value) keeps insertion silent, so an unknown
		* stored string can never start speaking a transcript by surprise.
		*/
		function normalizeAutoReadAfterInsert(value) {
			return typeof value === "string" && value.trim() === "on" ? "on" : "off";
		}
		/**
		* Resolve a stored automatic assistant-reply reading setting. Only the exact
		* opt-in value 'on' enables the automatic reading; anything else (including
		* a missing value) keeps replies silent until Listen is clicked, so an
		* unknown stored string can never start speaking a reply by surprise.
		*/
		function normalizeAutoReadAssistantReplies(value) {
			return typeof value === "string" && value.trim() === "on" ? "on" : "off";
		}
		/** Texts read-aloud may read: the composer draft, assistant replies, or both (the default). */
		const READ_ALOUD_SCOPE_OPTIONS = [
			"both",
			"draft",
			"assistant"
		];
		/**
		* Resolve a stored read-aloud scope setting to one of the offered scopes.
		* Anything else — including a missing value — falls back to 'both', so a
		* hand-edited config cannot hide every Listen surface by surprise.
		*/
		function normalizeReadAloudScope(value) {
			if (typeof value !== "string") return "both";
			const trimmed = value.trim();
			return READ_ALOUD_SCOPE_OPTIONS.includes(trimmed) ? trimmed : "both";
		}
		function isApiError(value) {
			if (typeof value !== "object" || value === null) return false;
			const record = value;
			if (record.ok !== false || typeof record.error !== "object" || record.error === null) return false;
			return typeof record.error.code === "string";
		}
		//#endregion
		//#region src/client/api.ts
		/** Same-origin browser client for the /api/voice-cli Host routes. */
		var ApiFailure = class extends Error {
			code;
			status;
			constructor(code, status = 0, message) {
				super(message ?? code);
				this.name = "ApiFailure";
				this.code = code;
				this.status = status;
			}
		};
		async function payloadOf(response) {
			try {
				const text = await response.text();
				if (text.trim() === "") return void 0;
				const parsed = JSON.parse(text);
				return typeof parsed === "object" && parsed !== null ? parsed : void 0;
			} catch {
				return;
			}
		}
		function failureOf(response, payload) {
			if (isApiError(payload)) return new ApiFailure(payload.error.code, response.status, payload.error.message);
			if (response.status === 403) return new ApiFailure("forbidden", response.status);
			return new ApiFailure("network", response.status, `request failed with status ${response.status}`);
		}
		async function fetchOrThrow(url, init) {
			try {
				return await fetch(url, {
					cache: "no-store",
					...init
				});
			} catch (error) {
				if (error instanceof DOMException && error.name === "AbortError") throw error;
				if (typeof error === "object" && error !== null && error.name === "AbortError") throw error;
				throw new ApiFailure("network");
			}
		}
		/** Read the full preflight/settings status. */
		async function fetchStatus(refresh = false, signal) {
			const response = await fetchOrThrow(`${API_PREFIX}/status${refresh ? "?refresh=1" : ""}`, {
				method: "GET",
				...signal === void 0 ? {} : { signal }
			});
			const payload = await payloadOf(response);
			if (!response.ok) throw failureOf(response, payload);
			if (payload === void 0 || !("settings" in payload) || !("cli" in payload)) throw new ApiFailure("network", response.status);
			return payload;
		}
		/** Persist changed fields through the Host's config editor. */
		async function saveSettings(patch) {
			const response = await fetchOrThrow(`${API_PREFIX}/config`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(patch)
			});
			const payload = await payloadOf(response);
			if (!response.ok || payload?.ok !== true) throw failureOf(response, payload);
		}
		/** List one folder level for the in-app audio.cpp program chooser. */
		async function listPickerFiles(path) {
			const response = await fetchOrThrow(`${API_PREFIX}/picker/files`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ path })
			});
			const payload = await payloadOf(response);
			if (!response.ok || payload?.ok !== true || typeof payload.path !== "string" || !Array.isArray(payload.entries)) throw failureOf(response, payload);
			return payload;
		}
		/** Ask the local Host to open the operating system's native executable picker. */
		async function pickProgramFile(initialPath, title) {
			const response = await fetchOrThrow(`${API_PREFIX}/picker/native`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					initialPath,
					title
				})
			});
			const payload = await payloadOf(response);
			if (!response.ok || payload?.ok !== true) throw failureOf(response, payload);
			if (payload.outcome === "picked" && typeof payload.path === "string" && payload.path !== "") return {
				outcome: "picked",
				path: payload.path
			};
			if (payload.outcome === "cancelled" || payload.outcome === "unavailable") return { outcome: payload.outcome };
			throw failureOf(response, payload);
		}
		/** Ask the Host to search again for a verified audio.cpp program. */
		async function detectCli() {
			const response = await fetchOrThrow(`${API_PREFIX}/cli/detect`, { method: "POST" });
			const payload = await payloadOf(response);
			if (!response.ok || payload?.ok !== true) throw failureOf(response, payload);
			if (payload.outcome === "found" && typeof payload.path === "string" && payload.path !== "" && typeof payload.version === "string" && payload.version !== "") return {
				outcome: "found",
				path: payload.path,
				version: payload.version
			};
			if (payload.outcome === "not-found") return { outcome: "not-found" };
			throw failureOf(response, payload);
		}
		/**
		* Ask the Host to synthesize one text locally with the selected reading
		* voice and return the WAV audio as a Blob. The request never leaves this
		* machine: the Host routes it to the local audio.cpp CLI and returns the
		* generated audio bytes (played through a local object URL, never a URL
		* fetch).
		*/
		async function speakText(text, signal) {
			const response = await fetchOrThrow(`${API_PREFIX}/speak`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ text }),
				...signal === void 0 ? {} : { signal }
			});
			if (!response.ok) throw failureOf(response, await payloadOf(response));
			return response.blob();
		}
		/** Send one 16 kHz mono PCM16 WAV recording and return the transcript. */
		async function transcribeWav(audio, signal) {
			const response = await fetchOrThrow(`${API_PREFIX}/transcribe`, {
				method: "POST",
				headers: { "content-type": "audio/wav" },
				body: audio,
				signal
			});
			const payload = await payloadOf(response);
			if (!response.ok || payload?.ok !== true) throw failureOf(response, payload);
			if (typeof payload.text !== "string") throw new ApiFailure("network", response.status);
			return payload.text;
		}
		/** Ask the Host to start downloading one package from its computed catalog. */
		async function startDownload(packageId) {
			const response = await fetchOrThrow(`${API_PREFIX}/download`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ packageId })
			});
			const payload = await payloadOf(response);
			if (!response.ok || payload?.ok !== true) throw failureOf(response, payload);
		}
		/** Ask the Host to stop the active model download. */
		async function cancelDownload() {
			const response = await fetchOrThrow(`${API_PREFIX}/download/cancel`, { method: "POST" });
			const payload = await payloadOf(response);
			if (!response.ok || payload?.ok !== true) throw failureOf(response, payload);
			return payload.cancelled === true;
		}
		/**
		* Ask the Host to remove one installed model's files. Only the package id
		* travels; the Host resolves and confines the deletion itself. Returns the
		* number of bytes freed.
		*/
		async function removeModel(modelId) {
			const response = await fetchOrThrow(`${API_PREFIX}/model/remove`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ modelId })
			});
			const payload = await payloadOf(response);
			if (!response.ok || payload?.ok !== true) throw failureOf(response, payload);
			return typeof payload.freedBytes === "number" && Number.isFinite(payload.freedBytes) && payload.freedBytes >= 0 ? payload.freedBytes : 0;
		}
		/** Extract a stable failure code from unknown errors thrown by API helpers. */
		function failureCode(error) {
			if (error instanceof ApiFailure) return error.code;
			if (typeof error === "object" && error !== null && typeof error.code === "string") return error.code;
			return "network";
		}
		const pending = /* @__PURE__ */ new Map();
		const listeners = /* @__PURE__ */ new Set();
		const dictationBusySessions = /* @__PURE__ */ new Set();
		let readingHolder = null;
		let readingKeyCounter = 0;
		function pendingKey(sessionId, turn) {
			return `${sessionId}\u0000${turn}`;
		}
		function notify(event) {
			for (const listener of [...listeners]) try {
				listener(event);
			} catch {}
		}
		/** Allocate a unique key identifying one reading owner (one button instance). */
		function createReadingKey(prefix) {
			readingKeyCounter += 1;
			return `${prefix}:${readingKeyCounter}`;
		}
		/**
		* Record that a turn just finalized in a session. Idempotent per turn: a
		* second observer of the same conversation re-emitting changes nothing.
		*/
		function emitAssistantFinalized(sessionId, turn, now = Date.now()) {
			pending.set(pendingKey(sessionId, turn), {
				sessionId,
				turn,
				at: now
			});
			notify({
				kind: "finalized",
				sessionId,
				turn
			});
		}
		/** Subscribe to coordinator events; returns the unsubscribe function. */
		function subscribeAssistantAutoRead(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}
		/**
		* Publish whether dictation capture is running in a session. While busy, a
		* pending auto-read waits instead of speaking over the microphone; the
		* transition back to idle is broadcast so the waiting action can start.
		*/
		function setAssistantDictationBusy(sessionId, busy) {
			const was = dictationBusySessions.has(sessionId);
			if (busy) dictationBusySessions.add(sessionId);
			else dictationBusySessions.delete(sessionId);
			if (was !== busy) notify({
				kind: "availability",
				sessionId
			});
		}
		/** Whether dictation capture is currently running in this session. */
		function isAssistantDictationBusy(sessionId) {
			return dictationBusySessions.has(sessionId);
		}
		/** Announce that a dictation just started, so an automatic reading stops at once. */
		function notifyAssistantDictationStarted(sessionId) {
			notify({
				kind: "dictation-started",
				sessionId
			});
		}
		/** Take the shared voice when free; false while another reading owns it. */
		function tryClaimAssistantReading(key) {
			if (readingHolder !== null && readingHolder !== key) return false;
			readingHolder = key;
			return true;
		}
		/**
		* Take the shared voice regardless (a deliberate user click supersedes any
		* automatic reading), broadcasting the change so waiters stay waiting.
		*/
		function forceClaimAssistantReading(key) {
			readingHolder = key;
			notify({
				kind: "availability",
				sessionId: ""
			});
		}
		/** Release the shared voice when this owner still holds it. */
		function releaseAssistantReading(key) {
			if (readingHolder !== key) return;
			readingHolder = null;
			notify({
				kind: "availability",
				sessionId: ""
			});
		}
		/**
		* Try to turn a finalized hint into a reading for `readingKey`.
		*
		* - 'none': nothing pending for this (session, turn), or the hint expired
		*   (only checked while no dictation is running, so a dictation that
		*   outlasts the TTL still gets its deferred reading once capture ends).
		* - 'wait': pending, but dictation is capturing in this session or another
		*   reading owns the voice; the caller stays subscribed and retries on the
		*   next availability event.
		* - 'start': the hint is consumed and the voice is claimed for `readingKey`;
		*   the caller must release it when its reading ends.
		*/
		function claimPendingAssistantRead(sessionId, turn, readingKey, maxAgeMs, now = Date.now()) {
			const entry = pending.get(pendingKey(sessionId, turn));
			if (entry === void 0) return "none";
			if (isAssistantDictationBusy(sessionId)) return "wait";
			if (now - entry.at > maxAgeMs) {
				pending.delete(pendingKey(sessionId, turn));
				return "none";
			}
			if (readingHolder !== null && readingHolder !== readingKey) return "wait";
			pending.delete(pendingKey(sessionId, turn));
			readingHolder = readingKey;
			return "start";
		}
		/** Drop a finalized hint without reading (a manual Listen of that message supersedes it). */
		function discardPendingAssistantRead(sessionId, turn) {
			pending.delete(pendingKey(sessionId, turn));
		}
		/** Forget every pending hint and the dictation flag of a session that was left. */
		function clearAssistantFinalizedForSession(sessionId) {
			for (const [key, entry] of pending) if (entry.sessionId === sessionId) pending.delete(key);
			dictationBusySessions.delete(sessionId);
		}
		/** Reduce a chat timeline to its turn signal; a turn with no `end` is still open. */
		function assistantTurnSignalOf(turns) {
			const openTurns = [];
			let latestClosedTurn = null;
			let latestClosedEndSeq = -1;
			for (const [turn, location] of turns) if (location.end === void 0) openTurns.push(turn);
			else if (location.end.seq > latestClosedEndSeq) {
				latestClosedEndSeq = location.end.seq;
				latestClosedTurn = turn;
			}
			openTurns.sort((left, right) => left - right);
			return {
				openTurns,
				latestClosedTurn,
				latestClosedEndSeq
			};
		}
		/** Encode a turn signal as one string that changes only on turn lifecycle events. */
		function encodeAssistantTurnSignal(signal) {
			return `${signal.openTurns.join(",")}|${signal.latestClosedTurn ?? ""}:${signal.latestClosedEndSeq}`;
		}
		/** Decode a string produced by {@link encodeAssistantTurnSignal}. */
		function decodeAssistantTurnSignal(text) {
			const [openText, closedText] = text.split("|");
			const openTurns = (openText ?? "").split(",").filter((part) => part !== "").map((part) => Number(part)).filter((turn) => Number.isInteger(turn) && turn >= 0);
			const [turnText = "", seqText = ""] = (closedText ?? "").split(":");
			const closedTurn = Number(turnText);
			const closedSeq = seqText === "" ? -1 : Number(seqText);
			return {
				openTurns,
				latestClosedTurn: turnText !== "" && Number.isInteger(closedTurn) && closedTurn >= 0 ? closedTurn : null,
				latestClosedEndSeq: Number.isFinite(closedSeq) && closedSeq >= 0 ? closedSeq : -1
			};
		}
		/**
		* Stateful open→closed transition detector for one conversation occurrence.
		*
		* Prime rule: the first observation while the session window is open only
		* records what is already there (open turns and the greatest closed end
		* seq); history that arrives already closed can therefore never emit.
		* While the window is not open (loading, resync) observations are ignored
		* and the next open observation re-primes. Afterwards a turn emits exactly
		* when the greatest closed end seq grows past everything seen before *and*
		* that turn was observed open earlier — a turn first seen already closed
		* (an older page, a jump target, a restored window) only raises the prime.
		*/
		var AssistantFinalizationTracker = class {
			sessionId = null;
			primed = false;
			openSeen = /* @__PURE__ */ new Set();
			highWaterEndSeq = -1;
			/** Forget every observation; the next open observation primes again. */
			reset() {
				this.sessionId = null;
				this.primed = false;
				this.openSeen = /* @__PURE__ */ new Set();
				this.highWaterEndSeq = -1;
			}
			/**
			* Feed one observation; returns the turns that finalized since the
			* previous one (at most the latest closed turn, which is the only turn
			* that can close between two observations of a sequential conversation).
			*/
			observe(sessionId, isOpen, signal) {
				if (sessionId !== this.sessionId) {
					this.sessionId = sessionId;
					this.primed = false;
					this.openSeen = /* @__PURE__ */ new Set();
					this.highWaterEndSeq = -1;
				}
				if (!isOpen) {
					this.primed = false;
					return [];
				}
				if (!this.primed) {
					this.primed = true;
					this.openSeen = new Set(signal.openTurns);
					this.highWaterEndSeq = signal.latestClosedEndSeq;
					return [];
				}
				const emitted = [];
				if (signal.latestClosedEndSeq > this.highWaterEndSeq) {
					if (signal.latestClosedTurn !== null && this.openSeen.has(signal.latestClosedTurn)) emitted.push(signal.latestClosedTurn);
					this.highWaterEndSeq = signal.latestClosedEndSeq;
				}
				this.openSeen = new Set(signal.openTurns);
				return emitted;
			}
		};
		//#endregion
		//#region src/client/controls.ts
		/** KeyboardEvent.code values that only modify a chord instead of carrying it. */
		const MODIFIER_KEY_CODES = /* @__PURE__ */ new Set([
			"AltLeft",
			"AltRight",
			"AltGraph",
			"ControlLeft",
			"ControlRight",
			"MetaLeft",
			"MetaRight",
			"ShiftLeft",
			"ShiftRight"
		]);
		/** True when a KeyboardEvent.code is a pure chord modifier, never its main key. */
		function isModifierKeyCode(code) {
			return MODIFIER_KEY_CODES.has(code);
		}
		const controls = /* @__PURE__ */ new Map();
		/** Register one mounted composer activity root for shortcut targeting. */
		function registerVoiceControl(root, control) {
			controls.set(root, control);
			return () => {
				if (controls.get(root) === control) controls.delete(root);
			};
		}
		function isVisible(root) {
			if (!root.isConnected) return false;
			const view = root.ownerDocument.defaultView;
			if (view === null) return false;
			const style = view.getComputedStyle(root);
			if (style.display === "none" || style.visibility === "hidden") return false;
			if (root.getClientRects().length > 0) return true;
			const bounds = root.getBoundingClientRect();
			return bounds.width > 0 || bounds.height > 0;
		}
		/**
		* Resolve the activity that belongs to the conversation receiving keyboard input.
		* With a surrounding conversation occurrence, its own mounted control wins. Outside
		* one, an unambiguous single visible control may handle the shortcut.
		*/
		function voiceControlForTarget(target) {
			const visible = [...controls].filter(([root]) => isVisible(root));
			if (visible.length === 0) return void 0;
			const occurrence = target?.closest("[data-conversation-session]") ?? null;
			if (occurrence !== null) return visible.find(([root]) => occurrence.contains(root))?.[1];
			return visible.length === 1 ? visible[0]?.[1] : void 0;
		}
		/**
		* Every registered control, for push-to-talk release forwarding: a release
		* is only meaningful to the one control that is recording, and every other
		* control ignores it, so broadcasting a keyup never disturbs idle composers.
		*/
		function allVoiceControls() {
			return [...controls.values()];
		}
		/** Find the Lexical draft editor that shares a composer with this activity. */
		function findDraftEditor(anchor) {
			if (anchor === null) return null;
			const document = anchor.ownerDocument;
			let node = anchor.parentElement;
			while (node !== null && node !== document.body && node !== document.documentElement) {
				const candidates = node.querySelectorAll("[role=\"textbox\"][contenteditable=\"true\"], [contenteditable=\"true\"][role=\"textbox\"]");
				for (const candidate of candidates) {
					if (candidate === anchor || candidate.contains(anchor)) continue;
					if (candidate.matches("[disabled], [aria-disabled=\"true\"], [inert]")) continue;
					return candidate;
				}
				if (node.matches("[data-conversation-session], [data-conversation-region]")) break;
				node = node.parentElement;
			}
			return null;
		}
		/** Focus the draft editor without scrolling the conversation. */
		function focusDraftEditor(editor) {
			if (editor === null || !editor.isConnected) return;
			try {
				editor.focus({ preventScroll: true });
			} catch {
				try {
					editor.focus();
				} catch {}
			}
		}
		/**
		* The selected range inside the draft editor, in draft coordinates, or null
		* when there is no usable selection. Draft coordinates join paragraphs with
		* a newline, which DOM ranges do not count, so each preceding paragraph
		* adds one. Editors holding reference chips or other non-editable nodes are
		* refused outright: their DOM text length does not match draft coordinates,
		* and the caller's captured caret span stays authoritative there.
		*/
		function editorSelectionRange(editor) {
			const selection = editor.ownerDocument.defaultView?.getSelection();
			if (selection === void 0 || selection === null || selection.rangeCount === 0) return null;
			const range = selection.getRangeAt(0);
			if (range.collapsed) return null;
			if (!editor.contains(range.startContainer) || !editor.contains(range.endContainer)) return null;
			if (editor.querySelector("[contenteditable=\"false\"]") !== null) return null;
			const start = draftOffsetOf(editor, range.startContainer, range.startOffset);
			const end = draftOffsetOf(editor, range.endContainer, range.endOffset);
			if (start === null || end === null || start >= end) return null;
			return {
				start,
				end
			};
		}
		function draftOffsetOf(editor, container, offset) {
			const probe = editor.ownerDocument.createRange();
			try {
				probe.setStart(editor, 0);
				probe.setEnd(container, offset);
			} catch {
				return null;
			}
			const textLength = probe.toString().length;
			let blockIndex;
			if (container === editor) blockIndex = offset;
			else {
				let node = container;
				while (node.parentNode !== null && node.parentNode !== editor) node = node.parentNode;
				if (node.parentNode !== editor) return null;
				blockIndex = [...editor.childNodes].indexOf(node);
				if (blockIndex < 0) return null;
			}
			return textLength + blockIndex;
		}
		/**
		* The draft editor's current text, one line per top-level block (paragraph,
		* heading, list), for read-aloud. Falls back to the editor's plain text
		* content when it holds no block children. Returns '' when there is no
		* editor or the draft is empty.
		*/
		function draftTextOf(editor) {
			if (editor === null || !editor.isConnected) return "";
			const blocks = [];
			for (const child of [...editor.childNodes]) {
				const text = (child.textContent ?? "").replace(/\s+/g, " ").trim();
				if (text !== "") blocks.push(text);
			}
			if (blocks.length > 0) return blocks.join("\n");
			return (editor.textContent ?? "").replace(/\s+/g, " ").trim();
		}
		/**
		* The assistant prose belonging to the message whose action row carries
		* `anchor`, for read-aloud from the assistant-actions slot.
		*
		* That slot receives only the durable message id — the message text itself
		* is not part of its owner props — so the text is read from the rendered
		* message around the anchor: climb from the turn tail (`[data-turn-tail]`)
		* to the smallest ancestor that holds prose but no other turn tail, and
		* collect its outermost prose elements (paragraphs, headings, list items,
		* quotes) outside the tail. Returns '' when no prose can be found, in
		* which case the caller explains instead of reading something wrong.
		*
		* Only the final reply is read — never the turn's thinking or tool-call
		* process blocks (the shell's own copy action likewise keeps only text
		* blocks). The tail element itself is the reply container, so its prose
		* wins first; the ancestor fallback additionally skips every process
		* subtree, feature-detected from the shell's turn-process markers and
		* reasoning/thinking/tool module classes. Returns '' when no reply prose
		* can be found, in which case the caller explains instead of reading
		* something wrong.
		*/
		function assistantTextForAction(anchor) {
			if (anchor === null || !anchor.isConnected) return "";
			const tail = anchor.closest("[data-turn-tail]");
			if (tail === null) return "";
			const tailText = proseTextOf(tail, anchor);
			if (tailText !== "") return tailText;
			let container = tail.parentElement;
			let plainRoot = null;
			while (container !== null && container !== anchor.ownerDocument.body) {
				if (container.querySelectorAll("[data-turn-tail]").length > 1) break;
				plainRoot = container;
				const text = proseTextOf(container, tail);
				if (text !== "") return text;
				container = container.parentElement;
			}
			const siblings = precedingTurnSiblings(tail);
			if (siblings.length > 0) {
				const siblingText = proseOfRoots(siblings, anchor);
				if (siblingText !== "") return siblingText;
			}
			if (plainRoot !== null) {
				const plainText = plainTextOf(plainRoot, anchor, tail);
				if (plainText !== "") return plainText;
			}
			if (siblings.length > 0) {
				const plainText = plainTextOfRoots([...siblings, tail], anchor, tail);
				if (plainText !== "") return plainText;
			}
			return "";
		}
		/**
		* The turn number of the rendered turn tail carrying `anchor`, from the
		* shell's `data-turn-tail` marker. Used to match a finalized-turn hint from
		* the conversation store to the Listen action rendered for that turn.
		* Returns null outside a turn tail or when the marker carries no number.
		*/
		function assistantTurnOf(anchor) {
			const tail = anchor?.closest("[data-turn-tail]");
			if (tail === null || tail === void 0) return null;
			const turn = Number(tail.getAttribute("data-turn-tail"));
			return Number.isInteger(turn) && turn >= 0 ? turn : null;
		}
		/**
		* Sibling subtrees of this turn that precede its tail inside the first
		* ancestor holding several turn tails (the timeline column), stopping at
		* the previous turn's tail. These carry the markdown reply body and the
		* process narration in document order.
		*/
		function precedingTurnSiblings(tail) {
			let child = tail;
			let parent = tail.parentElement;
			while (parent !== null && parent !== tail.ownerDocument.body && parent.querySelectorAll("[data-turn-tail]").length <= 1) {
				child = parent;
				parent = parent.parentElement;
			}
			if (parent === null || parent === tail.ownerDocument.body) return [];
			const siblings = [];
			let previous = child.previousElementSibling;
			while (previous !== null) {
				if (previous.hasAttribute("data-turn-tail") || previous.querySelector("[data-turn-tail]") !== null) break;
				siblings.unshift(previous);
				previous = previous.previousElementSibling;
			}
			return siblings;
		}
		function proseOfRoots(roots, exclude) {
			const candidates = roots.flatMap((root) => [...root.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li, blockquote")]).filter((candidate) => !exclude.contains(candidate) && !isProcessProse(candidate));
			const blocks = [];
			for (const candidate of candidates) {
				if (candidates.some((other) => other !== candidate && other.contains(candidate))) continue;
				const text = spokenText(textExcludingCode(candidate));
				if (text !== "") blocks.push(text);
			}
			return blocks.join("\n").trim();
		}
		/**
		* Text of an element with inline-code and code-block subtrees removed:
		* paths, commands, and identifiers in `code` formatting are meant to be
		* seen, not heard letter by letter.
		*/
		function textExcludingCode(element) {
			const pieces = [];
			const visit = (node) => {
				for (const child of [...node.childNodes]) {
					if (child.nodeType === 3) {
						pieces.push(child.textContent ?? "");
						continue;
					}
					if (child.nodeType !== 1) continue;
					const childElement = child;
					if (childElement.tagName === "CODE" || childElement.tagName === "PRE") continue;
					visit(childElement);
				}
			};
			visit(element);
			return pieces.join("");
		}
		/**
		* Tidy read-aloud text after code removal: collapse whitespace, drop
		* empty brackets the removed span may leave behind, and pull closing
		* punctuation back against the preceding word.
		*/
		function spokenText(text) {
			return text.replace(/\s+/g, " ").replace(/\(\s*\)/g, "").replace(/\[\s*\]/g, "").replace(/\s+([,.)\]])/g, "$1").replace(/\s+/g, " ").trim();
		}
		/**
		* Plain-text fallback for replies the shell renders without prose block
		* elements (a short greeting can be a bare text node beside the tail):
		* every text node of the given roots that is neither inside a button nor
		* inside a process subtree (thinking/tool calls) nor inside our own
		* action span nor inside the tail's action row (whose usage/clock
		* metadata is not reply text), joined in document order.
		*/
		function plainTextOf(container, anchor, tail) {
			return plainTextOfRoots([container], anchor, tail);
		}
		function plainTextOfRoots(roots, anchor, tail) {
			const pieces = [];
			const ownRoot = anchor.closest(".vc-listenAction");
			const visit = (node) => {
				for (const child of [...node.childNodes]) {
					if (child.nodeType === 3) {
						const text = (child.textContent ?? "").replace(/\s+/g, " ").trim();
						if (text !== "") pieces.push(text);
						continue;
					}
					if (child.nodeType !== 1) continue;
					const element = child;
					if (element === ownRoot || element === anchor || anchor.contains(element)) continue;
					if (element.tagName === "BUTTON" || element.tagName === "STYLE" || element.tagName === "SCRIPT") continue;
					if (element.tagName === "CODE" || element.tagName === "PRE") continue;
					if (element.closest("[data-turn-process], [data-turn-process-messages], [data-turn-process-tool-calls], [data-turn-process-subagents]") !== null) continue;
					if (element !== tail && tail.contains(element) && typeof element.className === "string" && element.className.toLowerCase().includes("actions")) continue;
					visit(element);
				}
			};
			for (const root of roots) visit(root);
			return spokenText(pieces.join(" "));
		}
		/**
		* Whether a prose candidate belongs to the turn's process narration
		* (thinking/reasoning or tool calls) rather than the final reply.
		* Feature-detected from the shell's markers: `data-turn-process*`
		* containers, or a reasoning/thinking/tool module class on an ancestor
		* (hashed CSS-module class names keep those words as suffixes).
		*/
		function isProcessProse(candidate) {
			if (candidate.closest("[data-turn-process], [data-turn-process-messages], [data-turn-process-tool-calls], [data-turn-process-subagents]") !== null) return true;
			let ancestor = candidate;
			while (ancestor !== null) {
				if ((typeof ancestor.className === "string" ? ancestor.className.toLowerCase().split(/\s+/) : []).some((token) => token.includes("reasoning") || token.includes("thinking") || token.includes("toolcall") || token.includes("tool-call"))) return true;
				ancestor = ancestor.parentElement;
			}
			return false;
		}
		function proseTextOf(container, exclude) {
			const candidates = [...container.querySelectorAll("p, h1, h2, h3, h4, h5, h6, li, blockquote")].filter((candidate) => !exclude.contains(candidate) && !isProcessProse(candidate));
			const blocks = [];
			for (const candidate of candidates) {
				if (candidates.some((other) => other !== candidate && other.contains(candidate))) continue;
				const text = spokenText(textExcludingCode(candidate));
				if (text !== "") blocks.push(text);
			}
			return blocks.join("\n").trim();
		}
		/** Copy text to the clipboard, with a textarea fallback for older engines. */
		async function copyTextToClipboard(text) {
			try {
				if (typeof navigator !== "undefined" && navigator.clipboard?.writeText !== void 0) {
					await navigator.clipboard.writeText(text);
					return true;
				}
			} catch {}
			try {
				const area = document.createElement("textarea");
				area.value = text;
				area.setAttribute("readonly", "");
				area.style.position = "fixed";
				area.style.opacity = "0";
				document.body.appendChild(area);
				area.select();
				area.setSelectionRange(0, text.length);
				const copied = document.execCommand("copy");
				area.remove();
				return copied;
			} catch {
				return false;
			}
		}
		function isApple(editor) {
			const platform = editor.ownerDocument.defaultView?.navigator.platform ?? "";
			return /mac|iphone|ipad|ipod/i.test(platform);
		}
		/**
		* Ask the focused Lexical editor to undo its latest edit. The synthetic
		* keyboard event follows Lexical's own undo chord without invoking another
		* plugin's shortcut or touching browser history.
		*/
		function dispatchEditorUndo(editor) {
			const view = editor.ownerDocument.defaultView;
			if (view === null) return false;
			const apple = isApple(editor);
			const init = {
				key: "z",
				code: "KeyZ",
				keyCode: 90,
				which: 90,
				ctrlKey: !apple,
				metaKey: apple,
				altKey: false,
				shiftKey: false,
				bubbles: true,
				cancelable: true
			};
			const event = new view.KeyboardEvent("keydown", init);
			editor.dispatchEvent(event);
			return event.defaultPrevented;
		}
		//#endregion
		//#region src/client/icons.tsx
		function MicrophoneIcon({ size = 18 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
						x: "9",
						y: "3",
						width: "6",
						height: "11",
						rx: "3"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5.5 11a6.5 6.5 0 0 0 13 0" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 17.5V21M9 21h6" })
				]
			});
		}
		function SpeakerIcon({ size = 18 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 9.5v5h3.5L12 19V5L7.5 9.5H4Z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" })]
			});
		}
		function StopIcon({ size = 14 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "currentColor",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					x: "6",
					y: "6",
					width: "12",
					height: "12",
					rx: "2.5"
				})
			});
		}
		function CloseIcon({ size = 14 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "2",
				strokeLinecap: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M6 6l12 12M18 6L6 18" })
			});
		}
		function UndoIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M9 14 4 9l5-5" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 9h10.5a5.5 5.5 0 0 1 0 11H11" })]
			});
		}
		function GearIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "12",
					cy: "12",
					r: "3"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" })]
			});
		}
		function CopyIcon({ size = 14 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					x: "9",
					y: "9",
					width: "11",
					height: "11",
					rx: "2"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" })]
			});
		}
		function CheckIcon({ size = 14 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "2",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 12.5 9.5 18 20 6.5" })
			});
		}
		function FolderIcon({ size = 15 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M3.5 7.5V6.2A1.7 1.7 0 0 1 5.2 4.5h4.1l2 2h7.5a1.7 1.7 0 0 1 1.7 1.7v9.6a1.7 1.7 0 0 1-1.7 1.7H5.2a1.7 1.7 0 0 1-1.7-1.7V7.5Z" })
			});
		}
		function PasteIcon({ size = 15 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
						x: "8",
						y: "4",
						width: "8",
						height: "4",
						rx: "1.2"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8 6H6.5A1.5 1.5 0 0 0 5 7.5v11A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-11A1.5 1.5 0 0 0 17.5 6H16" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8.5 11h7M8.5 14.5h7M8.5 18h4" })
				]
			});
		}
		function StarIcon({ size = 15 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "currentColor",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9L12 3.5Z" })
			});
		}
		function FileIcon({ size = 15 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M6.5 3.5h7l4 4v13h-11v-17Z" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M13.5 3.5v4h4" })]
			});
		}
		//#endregion
		//#region src/client/translations/de.ts
		const de = {
			dictate: "Mit Voice CLI diktieren",
			starting: "Mikrofon wird vorbereitet…",
			recording: "Aufnahme läuft…",
			recordingLeft: "noch {time}",
			pushToTalkHint: "Lassen Sie die Taste des Kurzbefehls los, wenn Sie fertig gesprochen haben.",
			transcribing: "Transkription läuft…",
			cancel: "Abbrechen",
			stop: "Beenden und transkribieren",
			discard: "Aufnahme verwerfen",
			retry: "Erneut versuchen",
			insert: "Einfügen",
			openSettings: "Einstellungen öffnen",
			dismiss: "Schließen",
			undoLast: "Letzte Transkription rückgängig machen",
			undoDone: "Letzte Transkription rückgängig gemacht.",
			undoFailed: "Die letzte Transkription konnte nicht rückgängig gemacht werden.",
			undoUnavailable: "Es gibt keine Transkription zum Rückgängigmachen.",
			history: "Transkriptionsverlauf",
			historyEmpty: "Noch keine Transkriptionen. Wenn Sie ein Diktat beenden, wird sein Text hier gespeichert – nur auf diesem Gerät.",
			historyLocal: "Nur in diesem Browser auf diesem Gerät gespeichert. Nichts davon wird irgendwohin gesendet.",
			historyClear: "Verlauf löschen",
			historyClearConfirm: "Alles löschen",
			historyCleared: "Verlauf gelöscht.",
			historyCopied: "Kopiert",
			historyCopy: "Transkription kopieren",
			historyClose: "Verlauf schließen",
			quickOptions: "Sprachoptionen",
			quickOpenFullSettings: "Vollständige Einstellungen öffnen",
			quickSaveFailed: "Diese Änderung konnte nicht gespeichert werden. Ihre bisherige Auswahl gilt weiterhin.",
			quickModelNone: "Noch kein Sprachmodell installiert. Öffnen Sie unten die vollständigen Einstellungen, um eines herunterzuladen.",
			quickModelMissing: "Das gewählte Sprachmodell ist nicht installiert. Wählen Sie oben ein anderes oder laden Sie es über die vollständigen Einstellungen unten herunter.",
			quickReadingVoiceNone: "Noch keine Vorlesestimme installiert. Öffnen Sie unten die vollständigen Einstellungen, um eine herunterzuladen.",
			quickReadingVoiceMissing: "Die gewählte Vorlesestimme ist nicht installiert. Wählen Sie oben eine andere oder laden Sie sie über die vollständigen Einstellungen unten herunter.",
			"install.title": "Bevor Sie diktieren: audio.cpp installieren",
			"install.body": "Voice CLI verwendet audio.cpp für die lokale Spracherkennung. audio.cpp und die Sprachmodelle sind nicht enthalten: Laden Sie die neueste offizielle Version herunter, entpacken Sie das gesamte Archiv und behalten Sie seine Ordner neben dem Programm.",
			"install.windows": "Für Windows herunterladen",
			"install.macos": "Für macOS herunterladen",
			"install.linux": "Für Linux herunterladen",
			"install.pickHeading": "Welche Datei herunterladen? Die Auslassungspunkte stehen für die Versionsnummer.",
			"install.exampleWindows": "Windows x64, am einfachsten (CPU)",
			"install.exampleWindowsCuda": "Windows x64 mit NVIDIA-GPU",
			"install.exampleMacApple": "macOS, Apple Silicon",
			"install.exampleMacIntel": "macOS, Intel",
			"install.exampleLinux": "Linux x64, am einfachsten (CPU)",
			"install.hint": "Laden Sie eine Datei herunter, deren Name bin enthält, wie in den Beispielen oben. Dateien mit lib sind Entwicklerbibliotheken, nicht das Programm. Für CUDA laden Sie das bin-Archiv und das passende cudart-Archiv herunter und entpacken beide in denselben Ordner. Entpacken Sie das gesamte Archiv und behalten Sie seine Ordner neben dem Programm.",
			"credits.poweredBy": "Basiert auf",
			"credits.createdBy": "erstellt von",
			"credits.starPlugin": "Voice CLI auf GitHub einen Stern geben",
			setupChecking: "Sprach-Einrichtung wird geprüft…",
			setupNeeded: "Das Sprachdiktat muss kurz eingerichtet werden. Wählen Sie in den Einstellungen des Plug-ins das Programm audio.cpp und ein installiertes Sprachmodell.",
			setupManual: "Öffnen Sie die Seite Plugins und wählen Sie Voice CLI, um die Einrichtung abzuschließen.",
			busy: "Ein anderes Diktat läuft bereits.",
			empty: "Es wurde keine Sprache erkannt. Versuchen Sie es erneut.",
			tooShort: "Das war zu kurz. Sprechen Sie etwas länger und beenden Sie dann die Aufnahme.",
			tooLong: "Die Aufnahme war zu lang. Halten Sie Diktate unter {minutes} Minuten.",
			timeout: "Die Transkription hat zu lange gedauert und wurde gestoppt. Versuchen Sie ein kürzeres Diktat oder ein schnelleres Modell bzw. Backend in den Einstellungen.",
			failed: "Die Transkription ist fehlgeschlagen. Prüfen Sie die Spracheinstellungen und versuchen Sie es erneut.",
			failedLong: "Die Transkription ist fehlgeschlagen. Manche Sprachmodelle kommen mit so langen Aufnahmen nicht zurecht; versuchen Sie ein kürzeres Diktat oder ein anderes Modell in den Einstellungen.",
			modelMissing: "Das ausgewählte Sprachmodell ist nicht mehr verfügbar. Wählen Sie es in den Einstellungen erneut aus.",
			backendMissing: "Das gewählte Rechen-Backend ist nicht verfügbar. Wählen Sie in den Einstellungen ein anderes.",
			permission: "Der Mikrofonzugriff wurde blockiert. Erlauben Sie DeepSeek Harness den Mikrofonzugriff im Browser oder in den Systemeinstellungen und versuchen Sie es erneut.",
			noDevice: "Kein Mikrofon gefunden. Schließen Sie eines an und versuchen Sie es erneut.",
			insecure: "Das Mikrofon erfordert eine sichere Seite. Öffnen Sie DeepSeek Harness über localhost oder HTTPS und versuchen Sie es erneut.",
			captureFailed: "Audio konnte nicht aufgenommen werden. Versuchen Sie es erneut.",
			decodeFailed: "Die Aufnahme konnte nicht verarbeitet werden. Versuchen Sie es erneut.",
			interrupted: "Das Mikrofon wurde unerwartet getrennt. Versuchen Sie es erneut.",
			conflict: "Der Entwurf hat sich während des Sprechens geändert. Fügen Sie die Transkription ein oder verwerfen Sie sie.",
			noConnection: "Der Sprachdienst hat nicht geantwortet. Versuchen Sie es erneut.",
			listen: "Entwurf anhören",
			listenMessage: "Diese Nachricht anhören",
			speaking: "Vorlesestimme wird vorbereitet…",
			playing: "Wird vorgelesen…",
			stopListening: "Vorlesen stoppen",
			listenEmpty: "Schreiben Sie zuerst etwas und hören Sie es sich dann vorlesen an.",
			listenNoModel: "Zum Vorlesen wird ein Vorlese-Modell benötigt. Laden Sie eines in den Plugin-Einstellungen herunter und hören Sie dann erneut.",
			listenSetupNeeded: "Zum Vorlesen muss zuerst das audio.cpp-Programm eingerichtet sein. Wählen Sie es in den Plugin-Einstellungen.",
			listenNoText: "Der Text dieser Nachricht wurde nicht gefunden.",
			listenFailed: "Das Vorlesen ist fehlgeschlagen. Prüfen Sie die Vorlesestimme in den Einstellungen und versuchen Sie es erneut.",
			listenTooLong: "Dieser Text ist zu lang für einmaliges Vorlesen. Kürzen Sie ihn und versuchen Sie es erneut.",
			listenTimeout: "Das Vorlesen hat zu lange gedauert und wurde gestoppt. Versuchen Sie einen kürzeren Text.",
			autoReadFailed: "Das Transkript wurde eingefügt, aber das Vorlesen ist fehlgeschlagen.",
			"settings.readingVoiceLabel": "Vorlesestimme",
			"settings.readingVoiceAuto": "Automatisch",
			"settings.readingVoiceHelp": "Die Stimme, die Texte vorliest — die Anhören-Schaltfläche für den Entwurf und die Aktion „Anhören“ bei Assistentennachrichten. Das Vorlesen bleibt auf diesem Computer; nichts wird in die Cloud gesendet. Automatisch wählt eine empfohlene installierte Vorlesestimme. Jeder Text startet das Stimmmodell neu, rechnen Sie mit einigen Sekunden Wartezeit.",
			"settings.readingVoiceAutoCurrent": "Aktuell in Gebrauch: {model}.",
			"settings.readingVoiceExplicitMissing": "Die gewählte Vorlesestimme ist in diesem Modellordner nicht installiert. Wählen Sie eine andere oder laden Sie sie unten herunter.",
			"settings.readingVoiceNone": "Noch keine Vorlesestimme installiert. Laden Sie unten eine herunter.",
			"settings.voiceLabel": "Stimme",
			"settings.voiceAuto": "Modellstandard",
			"settings.voiceHelp": "Die eingebaute Stimme des gewählten Vorlesemodells. Belassen Sie es beim Modellstandard, wenn Sie keine andere Stimme möchten.",
			"settings.readingLanguageLabel": "Vorlesesprache",
			"settings.readingLanguageHelp": "Die Sprache des vorgelesenen Textes. Automatisch überlässt die Entscheidung der gewählten Stimme; bei manchen Stimmen muss eine ausdrückliche Sprache zur Stimme passen.",
			"settings.ttsDownloadHeading": "Vorlesestimme herunterladen",
			"settings.ttsDownloadIntro": "Laden Sie eine Text-zu-Sprache-Vorlesestimme aus dem audio.cpp-Katalog herunter. Wie das Sprachmodell wird sie im obigen Modellordner gespeichert und läuft nur auf diesem Computer.",
			"settings.ttsDownloadLabel": "Herunterzuladende Vorlesestimme",
			"settings.ttsDownloadButton": "Vorlesestimme herunterladen",
			"settings.ttsDownloadDone": "{model} ist bereit und ausgewählt.",
			"settings.ttsDownloadNone": "Diese audio.cpp-Installation listet keine weitere Vorlesestimme.",
			"settings.ttsInstalledHeading": "Installierte Vorlesestimmen",
			"settings.ttsInstalledIntro": "Vorlesestimmen, die bereits auf diesem Computer vorhanden sind. Das Entfernen löscht ihre Dateien und gibt den Speicherplatz frei.",
			"settings.ttsModelInUse": "Aktive Vorlesestimme. Wählen Sie oben „Automatisch“ (oder eine andere Stimme) unter „Vorlesestimme“, um sie zu entfernen.",
			"settings.diagnosticTtsModels": "Vorlesestimmen: {installed} installiert; {downloadable} zum Herunterladen",
			"settings.diagnosticTtsModel": "Verwendete Vorlesestimme: {value}",
			"settings.diagnosticTtsModelAuto": "Verwendete Vorlesestimme: {model} (automatisch gewählt)",
			"settings.diagnosticTtsModelNamed": "Verwendete Vorlesestimme: {model}",
			"settings.heading": "Sprachdiktat",
			"settings.intro": "Verwandeln Sie Gesprochenes mit einem lokalen audio.cpp-Modell in bearbeitbaren Text im Chat-Entwurf. Nichts wird in die Cloud gesendet.",
			"settings.shortcutHint": "Starten, beenden oder widerrufen Sie das Diktat per Tastatur. Beide Voice-CLI-Befehle ändern Sie im Dialog „Tastaturkürzel“ von DSH.",
			"settings.shortcutAction": "Tastaturkürzel öffnen",
			"settings.shortcutUnavailable": "Die Tastaturkürzel von DSH konnten hier nicht geöffnet werden. Öffnen Sie sie stattdessen in den DSH-Einstellungen.",
			"settings.cliLabel": "audio.cpp-Programm",
			"settings.cliPlaceholder": "Vollständiger Pfad zu audiocpp_cli.exe",
			"settings.cliHelp": "Das auf diesem Computer installierte audio.cpp-Kommandozeilenprogramm (audiocpp_cli.exe unter Windows, audiocpp_cli unter macOS und Linux).",
			"settings.chooseProgram": "Programm auswählen…",
			"settings.cliDetect": "Automatisch erkennen",
			"settings.cliDetecting": "Wird erkannt…",
			"settings.cliDetectNotFound": "Es wurde kein audio.cpp-Programm automatisch gefunden. Geben Sie den vollständigen Pfad ein oder wählen Sie das Programm aus.",
			"settings.cliDetectFailed": "Das audio.cpp-Programm konnte nicht gesucht werden. Versuchen Sie es erneut.",
			"settings.cliDetectHelp": "Sie wissen nicht, wo sich das Programm befindet? Wählen Sie „Automatisch erkennen“, um an den üblichen Orten auf diesem Computer zu suchen.",
			"settings.pastePath": "Pfad einfügen",
			"settings.pasteFailed": "Die Zwischenablage konnte nicht gelesen werden. Klicken Sie in das Feld und drücken Sie stattdessen Strg+V (⌘V auf macOS).",
			"settings.browseFolder": "Ordner auswählen…",
			"settings.browseCliFailed": "Die Ordnerauswahl konnte nicht geöffnet werden. Versuchen Sie es erneut.",
			"filePicker.title": "audio.cpp-Programm auswählen",
			"filePicker.pathLabel": "Aktueller Ordner",
			"filePicker.up": "Übergeordneter Ordner",
			"filePicker.drive": "Laufwerk",
			"filePicker.loading": "Ordner wird geladen…",
			"filePicker.empty": "Keine Unterordner oder Programme in diesem Ordner.",
			"filePicker.truncated": "Dieser Ordner enthält zu viele Einträge. Wählen Sie einen spezielleren Ordner.",
			"filePicker.loadError": "Dieser Ordner konnte nicht geöffnet werden. Versuchen Sie es erneut oder wählen Sie einen anderen.",
			"filePicker.choose": "Dieses Programm auswählen",
			"settings.modelsRootLabel": "Modellordner",
			"settings.modelsRootPlaceholder": "Modellordner der audio.cpp-Installation",
			"settings.modelsRootHelp": "Wo heruntergeladene Sprachmodelle gespeichert werden. Lassen Sie das Feld leer, um den Ordner models neben dem Programm zu verwenden.",
			"settings.modelLabel": "Sprachmodell",
			"settings.modelAuto": "Automatisch",
			"settings.modelHelp": "Das Modell für die Spracherkennung. Automatisch wählt ein empfohlenes installiertes Modell.",
			"settings.modelAutoCurrent": "Derzeit wird {model} verwendet.",
			"settings.modelExplicitMissing": "Das ausgewählte Modell ist in diesem Modellordner nicht installiert. Wählen Sie ein anderes oder laden Sie es unten herunter.",
			"settings.modelNone": "Es ist noch kein kompatibles Sprachmodell installiert. Laden Sie unten eines herunter.",
			"settings.languageLabel": "Sprache",
			"settings.languageAuto": "Automatisch",
			"settings.languageHelp": "Die gesprochene Sprache. Automatisch lässt das Modell sie erkennen; eine feste Auswahl kann die Genauigkeit verbessern.",
			"settings.languageAutomaticOnly": "Dieses Modell erkennt die gesprochene Sprache automatisch.",
			"settings.backendLabel": "Rechen-Backend",
			"settings.backendAuto": "Automatisch",
			"settings.backendAutoCurrent": "Derzeit wird {backend} verwendet.",
			"settings.backendHelp": "Wo das Modell ausgeführt wird. Automatisch bevorzugt das schnellste verfügbare Gerät.",
			"settings.advanced": "Erweitert",
			"settings.dictationModeLabel": "So funktioniert der Diktat-Kurzbefehl",
			"settings.dictationModeToggle": "Einmal drücken zum Starten, erneut drücken zum Stoppen",
			"settings.dictationModePushToTalk": "Halten zum Sprechen, loslassen zum Transkribieren",
			"settings.dictationModeHelp": "Bei „Halten zum Sprechen“ halten Sie den Diktat-Kurzbefehl gedrückt, während Sie sprechen, und lassen Sie seine Haupttaste los, um zu transkribieren. Wird ein Loslassen nicht erkannt, etwa weil das Fenster den Fokus verloren hat, nutzen Sie die Stopptaste — oder die weiterhin geltende maximale Aufnahmelänge.",
			"settings.silenceStopLabel": "Aufnahme bei Stille beenden",
			"settings.silenceStopOff": "Aus (manuell beenden)",
			"settings.silenceStop1Second": "Nach 1 Sekunde Stille",
			"settings.silenceStop2Seconds": "Nach 2 Sekunden Stille",
			"settings.silenceStop3Seconds": "Nach 3 Sekunden Stille",
			"settings.silenceStop5Seconds": "Nach 5 Sekunden Stille",
			"settings.silenceStopHelp": "Standardmäßig aus: Eine Aufnahme läuft, bis Sie sie beenden (oder die maximale Länge erreichen). Wenn aktiviert, wird jeder gesprochene Abschnitt bei einer Pause transkribiert und eingefügt, und die Aufnahme endet nach einer zweiten Stillelänge ohne Sprache von selbst. Gilt für Mikrofon-Schaltfläche und Umschalt-Diktat; Push-to-Talk endet weiterhin beim Loslassen der Taste. Pausen innerhalb eines Satzes bleiben bis zur gewählten Länge sicher.",
			"settings.silenceStopPushToTalkHelp": "Nur im Umschaltmodus verfügbar: Beim Push-to-talk-Modus endet das Diktat beim Loslassen der Tastenkombination, daher gilt der Stopp bei Stille nicht. Ihre Auswahl bleibt gespeichert und gilt wieder, wenn Sie zum Umschaltmodus zurückkehren.",
			"settings.silenceStopHelpVadReady": "Ein Modell zur Erkennung von Sprache und Stille ist installiert: Stille vor und nach Ihren Worten wird vor der Transkription entfernt, sodass Diktate etwas schneller starten. Falls die Erkennung einmal fehlschlägt, wird Ihre Aufnahme unverändert transkribiert.",
			"settings.silenceStopHelpVadMissing": "Der automatische Stopp funktioniert auch ohne, aber das Entfernen der Stille rund um Ihre Worte braucht ein kleines Modell zur Erkennung von Sprache und Stille. Laden Sie es einmal herunter, dann werden Diktate etwas schneller; ohne es werden Aufnahmen unverändert transkribiert.",
			"settings.silenceStopHelpVadUnavailable": "Ihre audio.cpp-Version bietet kein Modell zur Erkennung von Sprache und Stille im Katalog, daher werden Aufnahmen unverändert transkribiert. Der automatische Stopp funktioniert trotzdem. Eine neuere audio.cpp-Version fügt ein solches Modell hinzu.",
			"settings.silenceStopVadDownloadButton": "Erkennungsmodell herunterladen",
			"settings.silenceStopVadReady": "{model} ist bereit. Stille rund um Ihre Worte wird vor der Transkription entfernt.",
			"settings.diagnosticSilenceStop": "Stopp bei Stille: {value}",
			"settings.diagnosticVadModel": "Sprach- und Stille-Erkennung: {value}",
			"settings.autoReadAfterInsertLabel": "Transkript nach dem Einfügen vorlesen",
			"settings.autoReadAfterInsertHelp": "Standardmäßig aus. Wenn ein, wird der gerade eingefügte Text sobald das Diktat endet vorgelesen — ohne weiteren Klick und nur der eingefügte Text, nie der gesamte Entwurf. Jedes Vorlesen lädt die Vorlesestimme neu, daher dauert es einige Sekunden, bis es beginnt. Ein neues Diktat oder das Hören an anderer Stelle beendet das Vorlesen. Ohne installierte Vorlesestimme oder bei einem Fehler beim Vorlesen endet das Diktat weiterhin genau wie sonst.",
			"settings.autoReadAfterInsertHelpNoVoice": "Noch ist keine Vorlesestimme installiert, daher wird nichts vorgelesen, bis Sie unter „Vorlesestimme herunterladen“ unten eine herunterladen.",
			"settings.autoReadAssistantRepliesLabel": "Antworten des Assistenten automatisch vorlesen",
			"settings.autoReadAssistantRepliesHelp": "Standardmäßig aus. Wenn ein, wird jede Antwort des Assistenten vorgelesen, sobald sie fertig ist — ohne zusätzlichen Klick und nur der endgültige Antworttext, nie das Nachdenken oder die Werkzeugaufrufe darüber. Bereits vorhandene Antworten werden nie gelesen, ebenso wenig ältere Antworten, zu denen Sie zurückscrollen: Nur eine Antwort, die fertig wird, während diese Seite geöffnet ist. Der Vorlesebereich oben muss Antworten des Assistenten einschließen. Während Sie diktieren oder eine andere Vorlesung läuft, wird nie gesprochen, und ein neues Diktat stoppt die Vorlesung. Ohne installierte Vorlesestimme oder wenn eine Antwort zu lang zum Vorlesen ist, wird nichts gelesen und das Gespräch geht wie üblich weiter. Jedes Vorlesen lädt die Vorlesestimme neu, daher dauert es einige Sekunden, bis es beginnt.",
			"settings.autoReadAssistantRepliesHelpNoVoice": "Noch ist keine Vorlesestimme installiert, daher wird nichts vorgelesen, bis Sie unter „Vorlesestimme herunterladen“ unten eine herunterladen.",
			"settings.readingScopeLabel": "Umfang der Vorlesefunktion",
			"settings.readingScopeHelp": "Die Anhören-Schaltflächen im Composer und das automatische Vorlesen nach dem Einfügen zählen als Entwurf; die Anhören-Schaltflächen an Antworten des Assistenten zählen als Antworten.",
			"settings.readingScopeBoth": "Beides",
			"settings.readingScopeDraft": "Nur der Chat-Entwurf",
			"settings.readingScopeAssistant": "Nur Antworten des Assistenten",
			"settings.diagnosticAutoReadAfterInsert": "Transkript nach dem Einfügen vorlesen: {value}",
			"settings.diagnosticAutoReadAssistantReplies": "Antworten des Assistenten automatisch vorlesen: {value}",
			"settings.diagnosticReadingScope": "Umfang der Vorlesefunktion: {value}",
			"settings.maxDurationLabel": "Maximale Aufnahmelänge",
			"settings.maxDurationHelp": "Wie lange ein Diktat laufen darf. Die Aufnahme stoppt sauber an dieser Grenze und transkribiert das Aufgenommene. Längere Diktate brauchen entsprechend länger zur Transkription, und manche Modelle arbeiten bei sehr langen Aufnahmen ungenauer.",
			"settings.maxDuration2Minutes": "2 Minuten",
			"settings.maxDuration5Minutes": "5 Minuten",
			"settings.maxDuration10Minutes": "10 Minuten",
			"settings.persistentServerLabel": "Persistenten audio.cpp-Server verwenden",
			"settings.persistentServerOn": "Ein",
			"settings.persistentServerOff": "Aus",
			"settings.persistentServerHelp": "Hält das Sprachmodell zwischen Diktaten geladen, sodass das nächste Diktat fast sofort startet. Es belegt außerdem mehr Arbeitsspeicher, solange DeepSeek Harness geöffnet ist. Wenn etwas schiefläuft, wechselt das Diktat automatisch zur Standardmethode zurück.",
			"settings.persistentServerReady": "Das Sprachmodell ist bereit. Ihr nächstes Diktat startet fast sofort.",
			"settings.persistentServerFailed": "Das Sprachmodell kann derzeit nicht bereit gehalten werden. Das Diktat verwendet stattdessen die Standardmethode.",
			"settings.idleUnloadLabel": "Sprachmodell bei Inaktivität entladen",
			"settings.idleUnloadNever": "Nie (geladen lassen)",
			"settings.idleUnload1Minute": "Nach 1 Minute",
			"settings.idleUnload5Minutes": "Nach 5 Minuten",
			"settings.idleUnload10Minutes": "Nach 10 Minuten",
			"settings.idleUnload30Minutes": "Nach 30 Minuten",
			"settings.idleUnloadHelp": "Gibt den vom Sprachmodell belegten Speicher nach dieser Zeit ohne Diktat frei, während der Bereitschaftsmodus aktiv bleibt. Das nächste Diktat dauert etwas länger, während das Modell erneut geladen wird.",
			"settings.idleUnloadHelpOff": "Wirkt nur, wenn der persistente Server oben aktiviert ist.",
			"settings.pythonLabel": "Python für Downloads",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "Optionales Python-3-Programm, das nur zum Herunterladen von Modellen verwendet wird.",
			"settings.managerLabel": "Modell-Manager",
			"settings.managerPlaceholder": "audiocpp_model_manager oder tools/model_manager_v2.py neben dem Programm",
			"settings.managerHelp": "Optionaler Pfad zum Modell-Manager von audio.cpp, entweder das Programm audiocpp_model_manager oder das Skript model_manager_v2.py. Leer lassen, um die Kopie neben dem Programm zu verwenden.",
			"settings.save": "Einstellungen speichern",
			"settings.saving": "Speichern…",
			"settings.saved": "Einstellungen gespeichert.",
			"settings.saveFailed": "Die Einstellungen konnten nicht gespeichert werden. Versuchen Sie es erneut.",
			"settings.downloadBusySave": "Ein Modell wird heruntergeladen. Ihre Änderungen werden gespeichert, sobald der Download abgeschlossen ist.",
			"settings.readOnly": "Die Einstellungen sind in diesem Profil schreibgeschützt.",
			"settings.cliFound": "audio.cpp {version} gefunden.",
			"settings.cliMissing": "Unter diesem Pfad wurde kein audio.cpp-Programm gefunden.",
			"settings.cliNotConfigured": "Geben Sie den Pfad zum audio.cpp-Programm ein.",
			"settings.cliError": "Das audio.cpp-Programm konnte nicht gestartet werden. Prüfen Sie den Pfad und versuchen Sie es erneut.",
			"settings.catalogMissing": "Der audio.cpp-Modellkatalog wurde nicht gefunden. Prüfen Sie, ob model_specs neben dem Programm oder oberhalb des Modellordners liegt.",
			"settings.backendUnavailable": "Das gewählte Rechen-Backend ist auf diesem Computer nicht verfügbar.",
			"settings.downloadHeading": "Ein Sprachmodell erhalten",
			"settings.downloadIntro": "Laden Sie ein Spracherkennungsmodell aus dem Katalog von audio.cpp herunter. Modelle werden im Modellordner oben gespeichert.",
			"settings.downloadLabel": "Herunterzuladendes Modell",
			"settings.downloadButton": "Modell herunterladen",
			"settings.downloading": "{model} wird heruntergeladen…",
			"settings.downloadingUnknown": "Modell wird heruntergeladen…",
			"settings.downloadCancel": "Download abbrechen",
			"settings.downloadDone": "{model} ist bereit und ausgewählt.",
			"settings.downloadFailed": "Der Modell-Download ist fehlgeschlagen. Prüfen Sie Ihre Verbindung und versuchen Sie es erneut.",
			"settings.downloadAlreadyRunning": "Ein Modell wird bereits heruntergeladen.",
			"settings.downloadCancelled": "Download abgebrochen.",
			"settings.downloadNone": "Diese audio.cpp-Installation führt kein weiteres kompatibles Modell auf.",
			"settings.downloadUnavailableManager": "Downloads in der App benötigen den Modell-Manager von audio.cpp. Installieren Sie die vollständige audio.cpp-Version oder geben Sie den Speicherort unter Erweitert an.",
			"settings.downloadUnavailablePython": "Downloads in der App benötigen den nativen Modell-Manager oder Python 3. Installieren Sie eines von beiden oder geben Sie den Python-Pfad unter Erweitert an.",
			"settings.downloadPythonLink": "Python von python.org herunterladen",
			"settings.guidedInstallPython": "Python mit einer geführten Sitzung installieren",
			"settings.guidedInstallAudioCpp": "audio.cpp mit einer geführten Sitzung installieren",
			"settings.guidedSessionOpened": "Eine neue Sitzung wurde mit den Installationsanweisungen im Nachrichtenfeld geöffnet, bereit zum Senden. Lesen Sie sie durch und senden Sie sie dann — nichts läuft, bis Sie senden.",
			"settings.guidedPromptCopied": "Von hier aus konnte keine Sitzung geöffnet werden. Die Installationsanweisungen wurden kopiert — fügen Sie sie in eine neue Unterhaltung ein, um zu beginnen.",
			"settings.guidedPromptReady": "Von hier aus konnte keine Sitzung geöffnet werden. Kopieren Sie die folgenden Anweisungen in eine neue Unterhaltung, um zu beginnen.",
			"settings.downloadUnavailableCatalog": "Downloads benötigen den Modellkatalog von audio.cpp. Prüfen Sie, ob der Ordner model_specs neben dem Programm vorhanden ist.",
			"settings.installedHeading": "Installierte Sprachmodelle",
			"settings.installedIntro": "Sprachmodelle, die schon auf diesem Computer sind. Das Entfernen eines Modells löscht seine Dateien und gibt den verwendeten Speicherplatz frei.",
			"settings.modelSizeOnDisk": "{size} auf diesem Computer",
			"settings.removeModel": "Entfernen",
			"settings.removeConfirm": "{model} entfernen? Seine Dateien werden von diesem Computer gelöscht, {size} werden freigegeben.",
			"settings.removeConfirmNoSize": "{model} entfernen? Seine Dateien werden von diesem Computer gelöscht.",
			"settings.removeConfirmButton": "Modell entfernen",
			"settings.modelInUse": "Aktives Modell. Zum Entfernen wählen Sie zuerst oben Automatisch (oder ein anderes Modell).",
			"settings.modelRemoved": "{model} wurde entfernt.",
			"settings.modelRemovedFreed": "{model} wurde entfernt, {size} wurden freigegeben.",
			"settings.modelRemoveFailed": "{model} konnte nicht entfernt werden. Versuchen Sie es erneut.",
			"settings.modelActiveCannotRemove": "Dieses Modell ist derzeit ausgewählt. Wählen Sie oben Automatisch und entfernen Sie es dann.",
			"settings.downloadNeedsSize": "Dieses Modell benötigt etwa {size} Speicherplatz.",
			"settings.downloadSpaceFree": "{free} ist dort frei, wo Modelle gespeichert werden.",
			"settings.downloadInsufficientSpace": "Nicht genügend Speicherplatz: Dieses Modell benötigt etwa {size}, aber nur {free} ist dort frei, wo Modelle gespeichert werden. Entfernen Sie ein anderes Modell oder geben Sie Speicherplatz frei und versuchen Sie es erneut.",
			"settings.downloadInsufficientSpaceShort": "Nicht genügend Speicherplatz dort, wo Modelle gespeichert werden. Entfernen Sie ein anderes Modell oder geben Sie Speicherplatz frei und versuchen Sie es erneut.",
			"settings.loading": "Sprach-Einrichtung wird geprüft…",
			"settings.loadError": "Die Spracheinstellungen konnten nicht geladen werden.",
			"settings.retry": "Erneut versuchen",
			"settings.ready": "Bereit zum Diktieren im Chat-Eingabebereich.",
			"settings.notReady": "Schließen Sie die Einrichtung unten ab, um das Diktat zu aktivieren.",
			"settings.diagnosticCopy": "Diagnose kopieren",
			"settings.diagnosticHeading": "Voice-CLI-Diagnose",
			"settings.diagnosticHint": "Für einen Fehlerbericht. Ein Klick kopiert einen Textblock und zeigt ihn unten an – die Vorschau ist genau das, was kopiert wurde; prüfen Sie sie, bevor Sie sie einfügen. Sie wird aus den gespeicherten Einstellungen auf dieser Seite erstellt und enthält Plugin-Version und Einrichtungszustand: audio.cpp-Programm und Rechen-Backends, Modellkatalog, Modelle, Modellordner, Modell-Manager und Python sowie das aktuelle Einrichtungsproblem. Sonst nichts – keine Transkription und kein Audio. Die Pfade sind enthalten (sie können Ihren Benutzernamen zeigen); entfernen Sie alles, was Sie nicht teilen möchten, aus dem eingefügten Text.",
			"settings.diagnosticCopied": "Diagnose kopiert. Prüfen Sie die Vorschau, wenn Sie möchten, und fügen Sie sie dann in Ihren Fehlerbericht ein.",
			"settings.diagnosticCopyFailed": "Automatisches Kopieren nicht möglich. Markieren Sie den Diagnosetext unten und kopieren Sie ihn selbst.",
			"settings.diagnosticNone": "keine Angabe",
			"settings.diagnosticPlugin": "Plugin-Version: {version}",
			"settings.diagnosticCliPath": "Pfad zu audio.cpp: {value}",
			"settings.diagnosticCliDetected": "audio.cpp-Programm gefunden, aber nicht gespeichert: {path} (Version {version})",
			"settings.diagnosticBackends": "Verfügbare Rechen-Backends: {value}",
			"settings.diagnosticActiveBackend": "Aktives Rechen-Backend: {value}",
			"settings.diagnosticCatalog": "Modellkatalog: {value}",
			"settings.diagnosticFound": "gefunden",
			"settings.diagnosticNotFound": "nicht gefunden",
			"settings.diagnosticModels": "Installierte Modelle: {installed}; angebotene downloadbare Modelle: {downloadable}",
			"settings.diagnosticModel": "Verwendetes Modell: {value}",
			"settings.diagnosticModelAuto": "Verwendetes Modell: {model} (automatisch gewählt)",
			"settings.diagnosticModelNamed": "Verwendetes Modell: {model}",
			"settings.diagnosticModelsFolder": "Modellordner: {value}",
			"settings.diagnosticServer": "Persistenter audio.cpp-Server: {value}",
			"settings.diagnosticServerOff": "aus (audiocpp_cli wird für jedes Diktat gestartet)",
			"settings.diagnosticServerReady": "ein, warm und bereit",
			"settings.diagnosticServerStopped": "ein, noch nicht gestartet (startet beim nächsten Diktat)",
			"settings.diagnosticServerStarting": "ein, startet jetzt",
			"settings.diagnosticServerFailed": "ein, aber derzeit nicht verfügbar (Standarddiktat wird verwendet)",
			"settings.diagnosticManagerReady": "Modell-Manager: bereit",
			"settings.diagnosticManagerNativeReady": "Modell-Manager: bereit (natives Programm: {path})",
			"settings.diagnosticManagerPythonReady": "Modell-Manager: bereit (Python-Skript: {path}; Python: {python}, Version {version})",
			"settings.diagnosticManagerNativeMissing": "Modell-Manager: natives Programm nicht gefunden unter {path}",
			"settings.diagnosticManagerScriptMissing": "Modell-Manager: Python-Skript nicht gefunden unter {path}",
			"settings.diagnosticManagerPythonMissing": "Modell-Manager: Python-Skript unter {path}, aber kein Python-3-Interpreter gefunden",
			"settings.diagnosticManagerNoCatalog": "Modell-Manager: nicht verfügbar, solange der Modellkatalog nicht gefunden ist",
			"settings.diagnosticManagerUnavailable": "Modell-Manager: nicht verfügbar",
			"settings.diagnosticSetupIssue": "Einrichtungsproblem: {value}",
			"settings.diagnosticIssueNone": "keines (diktierbereit)",
			"settings.diagnosticBannerHint": "Diagnose für einen Fehlerbericht kopieren",
			"settings.diagnosticUnsaved": "Noch nicht gespeicherte Änderungen sind nicht enthalten.",
			"settings.diagnosticStale": "Die Einstellungen haben sich seit dem Kopieren dieser Diagnose geändert. Kopieren Sie sie erneut für einen aktuellen Bericht.",
			"settings.diagnosticIssueModelNone": "Kein kompatibles Sprachmodell ist installiert.",
			"settings.diagnosticIssueModelMissing": "Das ausgewählte Sprachmodell ist nicht im Modellordner installiert.",
			"settings.diagnosticModelsFolderDefault": "Modellordner: {value} (Standardordner neben dem Programm)",
			"settings.languageCountOne": "{count} Sprache",
			"settings.languageCountMany": "{count} Sprachen",
			"shortcut.dictate": "Voice CLI: Diktat starten oder beenden",
			"shortcut.undo": "Voice CLI: letzte Transkription rückgängig machen"
		};
		//#endregion
		//#region src/client/translations/es.ts
		const es = {
			dictate: "Dictar con Voice CLI",
			starting: "Preparando el micrófono…",
			recording: "Grabando…",
			recordingLeft: "quedan {time}",
			pushToTalkHint: "Suelte la tecla del atajo cuando termine de hablar.",
			transcribing: "Transcribiendo…",
			cancel: "Cancelar",
			stop: "Detener y transcribir",
			discard: "Descartar grabación",
			retry: "Reintentar",
			insert: "Insertar",
			openSettings: "Abrir ajustes",
			dismiss: "Cerrar",
			undoLast: "Deshacer la última transcripción",
			undoDone: "Última transcripción deshecha.",
			undoFailed: "No se pudo deshacer la última transcripción.",
			undoUnavailable: "No hay ninguna transcripción que deshacer.",
			history: "Historial de transcripciones",
			historyEmpty: "Aún no hay transcripciones. Cuando termine un dictado, su texto se guardará aquí, solo en este dispositivo.",
			historyLocal: "Guardado solo en este navegador, en este dispositivo. Nada de esto se envía a ningún sitio.",
			historyClear: "Borrar historial",
			historyClearConfirm: "Borrar todo",
			historyCleared: "Historial borrado.",
			historyCopied: "Copiado",
			historyCopy: "Copiar transcripción",
			historyClose: "Cerrar historial",
			quickOptions: "Opciones de voz",
			quickOpenFullSettings: "Abrir la configuración completa",
			quickSaveFailed: "No se pudo guardar ese cambio. Su elección anterior sigue vigente.",
			quickModelNone: "Aún no hay ningún modelo de voz instalado. Abre la configuración completa abajo para descargar uno.",
			quickModelMissing: "El modelo de voz seleccionado no está instalado. Elige otro arriba o descárgalo desde la configuración completa abajo.",
			quickReadingVoiceNone: "Aún no hay ninguna voz de lectura instalada. Abre la configuración completa abajo para descargar una.",
			quickReadingVoiceMissing: "La voz de lectura seleccionada no está instalada. Elige otra arriba o descárgala desde la configuración completa abajo.",
			"install.title": "Antes de dictar: instale audio.cpp",
			"install.body": "Voice CLI usa audio.cpp para el reconocimiento de voz local. audio.cpp y sus modelos de voz no están incluidos: descargue la última versión oficial, descomprima el archivo completo y conserve sus carpetas junto al programa.",
			"install.windows": "Descargar para Windows",
			"install.macos": "Descargar para macOS",
			"install.linux": "Descargar para Linux",
			"install.pickHeading": "¿Qué archivo descargar? Los puntos suspensivos representan el número de versión.",
			"install.exampleWindows": "Windows x64, lo más sencillo (CPU)",
			"install.exampleWindowsCuda": "Windows x64 con GPU NVIDIA",
			"install.exampleMacApple": "macOS, Apple silicon",
			"install.exampleMacIntel": "macOS, Intel",
			"install.exampleLinux": "Linux x64, lo más sencillo (CPU)",
			"install.hint": "Descargue un archivo cuyo nombre contenga bin, como en los ejemplos anteriores. Los archivos con lib son bibliotecas para desarrolladores, no el programa. Para CUDA, descargue el archivo bin y el archivo cudart correspondiente y descomprímalos en la misma carpeta. Descomprima el archivo completo y conserve sus carpetas junto al programa.",
			"credits.poweredBy": "Impulsado por",
			"credits.createdBy": "creado por",
			"credits.starPlugin": "Dar una estrella a Voice CLI en GitHub",
			setupChecking: "Comprobando la configuración de voz…",
			setupNeeded: "El dictado por voz necesita una configuración rápida. Elija el programa audio.cpp y un modelo de voz instalado en los ajustes del complemento.",
			setupManual: "Abra la página Plugins y elija Voice CLI para terminar la configuración.",
			busy: "Ya hay otro dictado en curso.",
			empty: "No se reconoció habla. Inténtelo de nuevo.",
			tooShort: "Fue demasiado corto. Hable un poco más y luego deténgase.",
			tooLong: "La grabación fue demasiado larga. Mantenga los dictados por debajo de {minutes} minutos.",
			timeout: "La transcripción tardó demasiado y se detuvo. Pruebe un dictado más corto, o un modelo o backend más rápido en los ajustes.",
			failed: "La transcripción falló. Revise los ajustes de voz e inténtelo de nuevo.",
			failedLong: "La transcripción falló. Algunos modelos de voz no pueden con grabaciones tan largas; pruebe un dictado más corto u otro modelo en los ajustes.",
			modelMissing: "El modelo de voz seleccionado ya no está disponible. Vuelva a elegirlo en los ajustes.",
			backendMissing: "El backend de cálculo elegido no está disponible. Elija otro en los ajustes.",
			permission: "Se bloqueó el acceso al micrófono. Permita el acceso al micrófono para DeepSeek Harness en el navegador o en los ajustes del sistema e inténtelo de nuevo.",
			noDevice: "No se encontró ningún micrófono. Conecte uno e inténtelo de nuevo.",
			insecure: "El micrófono requiere una página segura. Abra DeepSeek Harness en localhost o mediante HTTPS e inténtelo de nuevo.",
			captureFailed: "No se pudo grabar audio. Inténtelo de nuevo.",
			decodeFailed: "No se pudo procesar la grabación. Inténtelo de nuevo.",
			interrupted: "El micrófono se detuvo inesperadamente. Inténtelo de nuevo.",
			conflict: "El borrador cambió mientras hablaba. Inserte la transcripción o descártela.",
			noConnection: "El servicio de voz no respondió. Inténtelo de nuevo.",
			listen: "Escuchar el borrador",
			listenMessage: "Escuchar este mensaje",
			speaking: "Preparando la voz de lectura…",
			playing: "Leyendo en voz alta…",
			stopListening: "Detener la lectura",
			listenEmpty: "Escriba algo primero y luego escúchelo leído en voz alta.",
			listenNoModel: "La lectura en voz alta necesita un modelo de voz de lectura. Descargue uno en los ajustes del plugin y vuelva a escuchar.",
			listenSetupNeeded: "La lectura en voz alta necesita primero configurar el programa audio.cpp. Selecciónelo en los ajustes del plugin.",
			listenNoText: "No se pudo encontrar el texto de este mensaje para leerlo.",
			listenFailed: "La lectura en voz alta falló. Revise la voz de lectura en los ajustes e inténtelo de nuevo.",
			listenTooLong: "Este texto es demasiado largo para leerse de una sola vez. Acórtelo e inténtelo de nuevo.",
			listenTimeout: "La lectura en voz alta tardó demasiado y se detuvo. Pruebe con un texto más corto.",
			autoReadFailed: "La transcripción se insertó, pero no se pudo leer en voz alta.",
			"settings.readingVoiceLabel": "Voz de lectura",
			"settings.readingVoiceAuto": "Automática",
			"settings.readingVoiceHelp": "La voz que lee los textos en voz alta: el botón de escucha del borrador y la acción de escucha en los mensajes del asistente. La lectura permanece en este equipo; nada se envía a la nube. Automática elige una voz de lectura instalada recomendada. Cada lectura inicia de nuevo el modelo de voz: espere unos segundos antes de que comience.",
			"settings.readingVoiceAutoCurrent": "En uso actualmente: {model}.",
			"settings.readingVoiceExplicitMissing": "La voz de lectura seleccionada no está instalada en esta carpeta de modelos. Elija otra o descárguela abajo.",
			"settings.readingVoiceNone": "Aún no hay ninguna voz de lectura instalada. Descargue una abajo.",
			"settings.voiceLabel": "Voz",
			"settings.voiceAuto": "Predeterminada del modelo",
			"settings.voiceHelp": "La voz integrada del modelo de lectura seleccionado. Déjela en la predeterminada del modelo si no quiere otra voz.",
			"settings.readingLanguageLabel": "Idioma de lectura",
			"settings.readingLanguageHelp": "El idioma del texto que se lee. Automática deja que decida la voz seleccionada; con algunas voces, un idioma explícito debe coincidir con la voz.",
			"settings.ttsDownloadHeading": "Obtener una voz de lectura",
			"settings.ttsDownloadIntro": "Descargue una voz de lectura de texto a voz desde el catálogo de audio.cpp. Igual que el modelo de voz, se guarda en la carpeta de modelos de arriba y solo se ejecuta en este equipo.",
			"settings.ttsDownloadLabel": "Voz de lectura para descargar",
			"settings.ttsDownloadButton": "Descargar voz de lectura",
			"settings.ttsDownloadDone": "{model} está lista y seleccionada.",
			"settings.ttsDownloadNone": "Esta instalación de audio.cpp no ofrece ninguna otra voz de lectura.",
			"settings.ttsInstalledHeading": "Voces de lectura instaladas",
			"settings.ttsInstalledIntro": "Voces de lectura ya presentes en este equipo. Eliminar una borra sus archivos y libera el espacio que ocupa.",
			"settings.ttsModelInUse": "Voz de lectura activa. Para eliminarla, elija primero «Automática» (u otra voz) en «Voz de lectura» arriba.",
			"settings.diagnosticTtsModels": "Voces de lectura: {installed} instaladas; {downloadable} descargables",
			"settings.diagnosticTtsModel": "Voz de lectura en uso: {value}",
			"settings.diagnosticTtsModelAuto": "Voz de lectura en uso: {model} (elegida automáticamente)",
			"settings.diagnosticTtsModelNamed": "Voz de lectura en uso: {model}",
			"settings.heading": "Dictado por voz",
			"settings.intro": "Convierta lo que dice en texto editable en el borrador del chat con un modelo local de audio.cpp. Nada se envía a la nube.",
			"settings.shortcutHint": "Inicie, detenga o deshaga el dictado con el teclado. Ambos comandos de Voice CLI se pueden cambiar en el diálogo Atajos de teclado de DSH.",
			"settings.shortcutAction": "Abrir atajos de teclado",
			"settings.shortcutUnavailable": "No se pudieron abrir los atajos de teclado de DSH aquí. Ábralos desde los ajustes de DSH.",
			"settings.cliLabel": "Programa audio.cpp",
			"settings.cliPlaceholder": "Ruta completa a audiocpp_cli.exe",
			"settings.cliHelp": "El programa de línea de comandos de audio.cpp instalado en este equipo (audiocpp_cli.exe en Windows, audiocpp_cli en macOS y Linux).",
			"settings.chooseProgram": "Elegir programa…",
			"settings.cliDetect": "Detectar automáticamente",
			"settings.cliDetecting": "Detectando…",
			"settings.cliDetectNotFound": "No se encontró automáticamente ningún programa de audio.cpp. Introduzca la ruta completa o elija el programa.",
			"settings.cliDetectFailed": "No se pudo buscar el programa de audio.cpp. Inténtelo de nuevo.",
			"settings.cliDetectHelp": "¿No sabe dónde está el programa? Elija Detectar automáticamente para buscar en las ubicaciones habituales de este equipo.",
			"settings.pastePath": "Pegar ruta",
			"settings.pasteFailed": "No se pudo leer el portapapeles. Haga clic en el campo y pulse Ctrl+V (⌘V en macOS).",
			"settings.browseFolder": "Elegir carpeta…",
			"settings.browseCliFailed": "No se pudo abrir el selector de carpeta. Inténtelo de nuevo.",
			"filePicker.title": "Elegir el programa audio.cpp",
			"filePicker.pathLabel": "Carpeta actual",
			"filePicker.up": "Carpeta superior",
			"filePicker.drive": "Unidad",
			"filePicker.loading": "Cargando carpeta…",
			"filePicker.empty": "No hay subcarpetas ni programas en esta carpeta.",
			"filePicker.truncated": "Esta carpeta tiene demasiados elementos para mostrarlos todos. Elija una carpeta más concreta.",
			"filePicker.loadError": "No se pudo abrir esta carpeta. Inténtelo de nuevo o elija otra.",
			"filePicker.choose": "Elegir este programa",
			"settings.modelsRootLabel": "Carpeta de modelos",
			"settings.modelsRootPlaceholder": "Carpeta de modelos de la instalación de audio.cpp",
			"settings.modelsRootHelp": "Dónde se guardan los modelos de voz descargados. Déjelo vacío para usar la carpeta models junto al programa.",
			"settings.modelLabel": "Modelo de voz",
			"settings.modelAuto": "Automático",
			"settings.modelHelp": "El modelo que convierte la voz en texto. Automático elige un modelo instalado recomendado.",
			"settings.modelAutoCurrent": "Usando actualmente {model}.",
			"settings.modelExplicitMissing": "El modelo seleccionado no está instalado en esta carpeta de modelos. Elija otro o descárguelo abajo.",
			"settings.modelNone": "Aún no hay ningún modelo de voz compatible instalado. Descargue uno abajo.",
			"settings.languageLabel": "Idioma",
			"settings.languageAuto": "Automático",
			"settings.languageHelp": "El idioma hablado. Automático deja que el modelo lo detecte; elegir un idioma puede mejorar la precisión.",
			"settings.languageAutomaticOnly": "Este modelo detecta automáticamente el idioma hablado.",
			"settings.backendLabel": "Backend de cálculo",
			"settings.backendAuto": "Automático",
			"settings.backendAutoCurrent": "Usando actualmente {backend}.",
			"settings.backendHelp": "Dónde se ejecuta el modelo. Automático prefiere el dispositivo más rápido disponible.",
			"settings.advanced": "Avanzado",
			"settings.dictationModeLabel": "Cómo funciona el atajo de dictado",
			"settings.dictationModeToggle": "Pulsar una vez para empezar, otra vez para detener",
			"settings.dictationModePushToTalk": "Mantener para hablar, soltar para transcribir",
			"settings.dictationModeHelp": "Con mantener para hablar, mantenga pulsado el atajo de dictado mientras habla y suelte su tecla principal para transcribir. Si no se detecta una suelta, por ejemplo cuando la ventana perdió el foco, use el botón de detener, o la duración máxima de grabación, que sigue aplicándose.",
			"settings.silenceStopLabel": "Detener la grabación con silencio",
			"settings.silenceStopOff": "Desactivado (detener manualmente)",
			"settings.silenceStop1Second": "Tras 1 segundo de silencio",
			"settings.silenceStop2Seconds": "Tras 2 segundos de silencio",
			"settings.silenceStop3Seconds": "Tras 3 segundos de silencio",
			"settings.silenceStop5Seconds": "Tras 5 segundos de silencio",
			"settings.silenceStopHelp": "Desactivado por defecto: la grabación continúa hasta que la detiene (o alcanza la duración máxima). Cuando está activado, cada tramo hablado se transcribe y se inserta al hacer una pausa, y la grabación se detiene sola tras un segundo silencio sin voz entre medias. Se aplica al botón del micrófono y al dictado conmutado; mantener para hablar sigue deteniéndose al soltar la tecla. Las pausas dentro de una frase son seguras hasta el tiempo elegido.",
			"settings.silenceStopPushToTalkHelp": "Disponible solo en modo alternado: con mantener para hablar, el dictado se detiene al soltar el atajo, por lo que la parada por silencio no se aplica. Su elección se conserva y volverá a aplicarse si regresa al modo alternado.",
			"settings.silenceStopHelpVadReady": "Hay un modelo de detección de voz instalado: el silencio antes y después de sus palabras también se recorta antes de la transcripción, así los dictados empiezan un poco antes. Si la detección falla alguna vez, su grabación se transcribe sin recortar.",
			"settings.silenceStopHelpVadMissing": "La detención automática funciona sin él, pero recortar el silencio alrededor de sus palabras necesita un pequeño modelo de detección de voz. Descárguelo una vez y los dictados serán un poco más rápidos; sin él, las grabaciones se transcriben tal como se hablaron.",
			"settings.silenceStopHelpVadUnavailable": "Su versión de audio.cpp no ofrece ningún modelo de detección de voz en su catálogo, así que las grabaciones se transcriben tal como se hablaron. La detención automática sigue funcionando. Una versión más reciente de audio.cpp lo añade.",
			"settings.silenceStopVadDownloadButton": "Descargar modelo de detección de voz",
			"settings.silenceStopVadReady": "{model} está listo. El silencio alrededor de sus palabras se recortará antes de la transcripción.",
			"settings.diagnosticSilenceStop": "Parar con silencio: {value}",
			"settings.diagnosticVadModel": "Modelo de detección de voz: {value}",
			"settings.autoReadAfterInsertLabel": "Leer la transcripción después de insertarla",
			"settings.autoReadAfterInsertHelp": "Desactivado de forma predeterminada. Cuando está activado, el texto que acaba de insertarse se lee en voz alta en cuanto termina el dictado: sin ningún clic más y solo el texto insertado, nunca el borrador completo. Cada lectura vuelve a cargar la voz de lectura, así que espera unos segundos antes de que empiece. Empezar un dictado nuevo o escuchar en otro lugar detiene la lectura. Si no hay una voz de lectura instalada o la lectura falla, el dictado termina exactamente como siempre.",
			"settings.autoReadAfterInsertHelpNoVoice": "Aún no hay una voz de lectura instalada: no se leerá nada en voz alta hasta que descargues una en «Obtener una voz de lectura» más abajo.",
			"settings.autoReadAssistantRepliesLabel": "Leer automáticamente las respuestas del asistente",
			"settings.autoReadAssistantRepliesHelp": "Desactivado de forma predeterminada. Cuando está activado, cada respuesta del asistente se lee en voz alta en cuanto termina: sin ningún clic más y solo el texto final de la respuesta, nunca el razonamiento ni las llamadas a herramientas anteriores. Las respuestas que ya están en la conversación nunca se leen, ni tampoco las respuestas antiguas a las que vuelves al desplazarte hacia atrás: solo se lee una respuesta que termina mientras esta página está abierta. El alcance de lectura anterior debe incluir las respuestas del asistente. Nunca se habla mientras dictas ni mientras se reproduce otra lectura, y empezar un dictado nuevo la detiene. Sin una voz de lectura instalada, o si una respuesta es demasiado larga para leerla, no se lee nada y la conversación continúa como siempre. Cada lectura vuelve a cargar la voz de lectura, así que espera unos segundos antes de que empiece.",
			"settings.autoReadAssistantRepliesHelpNoVoice": "Aún no hay una voz de lectura instalada: no se leerá nada en voz alta hasta que descargues una en «Obtener una voz de lectura» más abajo.",
			"settings.readingScopeLabel": "Alcance de la lectura en voz alta",
			"settings.readingScopeHelp": "Los botones Escuchar del compositor y la lectura automática tras la inserción cuentan como borrador; los botones Escuchar de las respuestas del asistente cuentan como respuestas.",
			"settings.readingScopeBoth": "Ambos",
			"settings.readingScopeDraft": "Solo el borrador del chat",
			"settings.readingScopeAssistant": "Solo respuestas del asistente",
			"settings.diagnosticAutoReadAfterInsert": "Lectura de la transcripción tras insertarla: {value}",
			"settings.diagnosticAutoReadAssistantReplies": "Leer automáticamente las respuestas del asistente: {value}",
			"settings.diagnosticReadingScope": "Alcance de la lectura en voz alta: {value}",
			"settings.maxDurationLabel": "Duración máxima de grabación",
			"settings.maxDurationHelp": "Cuánto puede durar un dictado. La grabación se detiene limpiamente en este límite y transcribe lo grabado. Los dictados más largos tardan proporcionalmente más en transcribirse, y algunos modelos son menos precisos con grabaciones muy largas.",
			"settings.maxDuration2Minutes": "2 minutos",
			"settings.maxDuration5Minutes": "5 minutos",
			"settings.maxDuration10Minutes": "10 minutos",
			"settings.persistentServerLabel": "Usar el servidor persistente de audio.cpp",
			"settings.persistentServerOn": "Activado",
			"settings.persistentServerOff": "Desactivado",
			"settings.persistentServerHelp": "Mantiene el modelo de voz cargado entre dictados, para que el siguiente empiece casi al instante. También ocupa más memoria mientras DeepSeek Harness está abierto. Si algo falla, el dictado vuelve automáticamente al método estándar.",
			"settings.persistentServerReady": "El modelo de voz está listo. Su próximo dictado empezará casi al instante.",
			"settings.persistentServerFailed": "No se puede mantener el modelo de voz listo en este momento. El dictado usa el método estándar.",
			"settings.idleUnloadLabel": "Descargar el modelo de voz tras la inactividad",
			"settings.idleUnloadNever": "Nunca (mantenerlo cargado)",
			"settings.idleUnload1Minute": "Después de 1 minuto",
			"settings.idleUnload5Minutes": "Después de 5 minutos",
			"settings.idleUnload10Minutes": "Después de 10 minutos",
			"settings.idleUnload30Minutes": "Después de 30 minutos",
			"settings.idleUnloadHelp": "Libera la memoria ocupada por el modelo de voz tras este tiempo sin dictado, manteniendo activo el modo listo. El siguiente dictado tarda un poco más mientras el modelo se vuelve a cargar.",
			"settings.idleUnloadHelpOff": "Solo funciona cuando el servidor persistente de arriba está activado.",
			"settings.pythonLabel": "Python para descargas",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "Programa opcional de Python 3 usado solo para descargar modelos.",
			"settings.managerLabel": "Gestor de modelos",
			"settings.managerPlaceholder": "audiocpp_model_manager o tools/model_manager_v2.py junto al programa",
			"settings.managerHelp": "Ruta opcional al gestor de modelos de audio.cpp, el programa audiocpp_model_manager o el script model_manager_v2.py. Déjela vacía para usar la copia junto al programa.",
			"settings.save": "Guardar ajustes",
			"settings.saving": "Guardando…",
			"settings.saved": "Ajustes guardados.",
			"settings.saveFailed": "No se pudieron guardar los ajustes. Inténtelo de nuevo.",
			"settings.downloadBusySave": "Se está descargando un modelo. Sus cambios se guardarán cuando termine la descarga.",
			"settings.readOnly": "Los ajustes son de solo lectura en este perfil.",
			"settings.cliFound": "Se encontró audio.cpp {version}.",
			"settings.cliMissing": "No se encontró ningún programa audio.cpp en esta ruta.",
			"settings.cliNotConfigured": "Introduzca la ruta del programa audio.cpp.",
			"settings.cliError": "No se pudo iniciar el programa audio.cpp. Revise la ruta e inténtelo de nuevo.",
			"settings.catalogMissing": "No se encontró el catálogo de modelos de audio.cpp. Compruebe que model_specs esté junto al programa o sobre la carpeta de modelos.",
			"settings.backendUnavailable": "El backend de cálculo elegido no está disponible en este equipo.",
			"settings.downloadHeading": "Obtener un modelo de voz",
			"settings.downloadIntro": "Descargue un modelo de reconocimiento de voz desde el catálogo de audio.cpp. Los modelos se guardan en la carpeta de modelos de arriba.",
			"settings.downloadLabel": "Modelo para descargar",
			"settings.downloadButton": "Descargar modelo",
			"settings.downloading": "Descargando {model}…",
			"settings.downloadingUnknown": "Descargando modelo…",
			"settings.downloadCancel": "Cancelar descarga",
			"settings.downloadDone": "{model} está listo y seleccionado.",
			"settings.downloadFailed": "La descarga del modelo falló. Revise su conexión e inténtelo de nuevo.",
			"settings.downloadAlreadyRunning": "Ya se está descargando un modelo.",
			"settings.downloadCancelled": "Descarga cancelada.",
			"settings.downloadNone": "Esta instalación de audio.cpp no incluye otro modelo compatible.",
			"settings.downloadUnavailableManager": "Las descargas desde la aplicación necesitan el gestor de modelos de audio.cpp. Instale la versión completa de audio.cpp o indique su ubicación en Avanzado.",
			"settings.downloadUnavailablePython": "Las descargas desde la aplicación necesitan el gestor nativo o Python 3. Instale uno de los dos o indique la ubicación de Python en Avanzado.",
			"settings.downloadPythonLink": "Descargar Python desde python.org",
			"settings.guidedInstallPython": "Instalar Python con una sesión guiada",
			"settings.guidedInstallAudioCpp": "Instalar audio.cpp con una sesión guiada",
			"settings.guidedSessionOpened": "Se abrió una nueva sesión con las instrucciones de instalación en su cuadro de mensaje, listas para enviar. Revísalas y envíalas: nada se ejecuta hasta que envíes.",
			"settings.guidedPromptCopied": "No se pudo abrir una sesión desde aquí. Las instrucciones de instalación se copiaron: pégalas en un chat nuevo para empezar.",
			"settings.guidedPromptReady": "No se pudo abrir una sesión desde aquí. Copia las instrucciones siguientes en un chat nuevo para empezar.",
			"settings.downloadUnavailableCatalog": "Las descargas necesitan el catálogo de modelos de audio.cpp. Compruebe que la carpeta model_specs esté junto al programa.",
			"settings.installedHeading": "Modelos de voz instalados",
			"settings.installedIntro": "Modelos de voz que ya están en este equipo. Quitar uno elimina sus archivos y libera el espacio que ocupa.",
			"settings.modelSizeOnDisk": "{size} en este equipo",
			"settings.removeModel": "Quitar",
			"settings.removeConfirm": "¿Quitar {model}? Sus archivos se eliminarán de este equipo y se liberarán {size}.",
			"settings.removeConfirmNoSize": "¿Quitar {model}? Sus archivos se eliminarán de este equipo.",
			"settings.removeConfirmButton": "Quitar modelo",
			"settings.modelInUse": "Modelo activo. Para quitarlo, elige primero Automático (u otro modelo) arriba.",
			"settings.modelRemoved": "{model} eliminado.",
			"settings.modelRemovedFreed": "{model} eliminado; se liberaron {size}.",
			"settings.modelRemoveFailed": "No se pudo quitar {model}. Inténtalo de nuevo.",
			"settings.modelActiveCannotRemove": "Ese modelo está seleccionado actualmente. Elige Automático arriba y después quítalo.",
			"settings.downloadNeedsSize": "Este modelo necesita aproximadamente {size} de espacio.",
			"settings.downloadSpaceFree": "Hay {free} libres donde se guardan los modelos.",
			"settings.downloadInsufficientSpace": "Espacio insuficiente: este modelo necesita aproximadamente {size}, pero solo hay {free} libres donde se guardan los modelos. Quita otro modelo o libera espacio y vuelve a intentarlo.",
			"settings.downloadInsufficientSpaceShort": "Espacio insuficiente donde se guardan los modelos. Quita otro modelo o libera espacio y vuelve a intentarlo.",
			"settings.loading": "Comprobando la configuración de voz…",
			"settings.loadError": "No se pudieron cargar los ajustes de voz.",
			"settings.retry": "Reintentar",
			"settings.ready": "Listo para dictar desde el campo de mensaje del chat.",
			"settings.notReady": "Termine la configuración de abajo para activar el dictado.",
			"settings.diagnosticCopy": "Copiar diagnóstico",
			"settings.diagnosticHeading": "Diagnóstico de Voice CLI",
			"settings.diagnosticHint": "Para un informe de error. Al hacer clic se copia un bloque de texto y se muestra abajo: la vista previa es exactamente lo copiado; revísela antes de pegarlo. Se genera a partir de los ajustes guardados de esta página y contiene la versión del complemento y el estado de configuración: programa audio.cpp y backends de cálculo, catálogo de modelos, modelos, carpeta de modelos, gestor de modelos y Python, y el problema de configuración actual. Nada más: sin transcripciones ni audio. Se incluyen las rutas (pueden mostrar su nombre de usuario); elimine del texto pegado lo que no quiera compartir.",
			"settings.diagnosticCopied": "Diagnóstico copiado. Revise la vista previa si lo desea y luego péguelo en su informe de error.",
			"settings.diagnosticCopyFailed": "No se pudo copiar automáticamente. Seleccione el texto del diagnóstico siguiente y cópielo usted mismo.",
			"settings.diagnosticNone": "ninguno",
			"settings.diagnosticPlugin": "Versión del complemento: {version}",
			"settings.diagnosticCliPath": "Ruta del programa audio.cpp: {value}",
			"settings.diagnosticCliDetected": "Programa audio.cpp detectado pero no guardado: {path} (versión {version})",
			"settings.diagnosticBackends": "Backends de cálculo disponibles: {value}",
			"settings.diagnosticActiveBackend": "Backend de cálculo activo: {value}",
			"settings.diagnosticCatalog": "Catálogo de modelos: {value}",
			"settings.diagnosticFound": "encontrado",
			"settings.diagnosticNotFound": "no encontrado",
			"settings.diagnosticModels": "Modelos instalados: {installed}; modelos descargables ofrecidos: {downloadable}",
			"settings.diagnosticModel": "Modelo en uso: {value}",
			"settings.diagnosticModelAuto": "Modelo en uso: {model} (elegido automáticamente)",
			"settings.diagnosticModelNamed": "Modelo en uso: {model}",
			"settings.diagnosticModelsFolder": "Carpeta de modelos: {value}",
			"settings.diagnosticServer": "Servidor persistente de audio.cpp: {value}",
			"settings.diagnosticServerOff": "desactivado (audiocpp_cli se lanza en cada dictado)",
			"settings.diagnosticServerReady": "activado, listo y cargado",
			"settings.diagnosticServerStopped": "activado, aún no iniciado (se inicia en el próximo dictado)",
			"settings.diagnosticServerStarting": "activado, iniciándose ahora",
			"settings.diagnosticServerFailed": "activado pero no disponible ahora (se usa el dictado estándar)",
			"settings.diagnosticManagerReady": "Gestor de modelos: listo",
			"settings.diagnosticManagerNativeReady": "Gestor de modelos: listo (programa nativo en {path})",
			"settings.diagnosticManagerPythonReady": "Gestor de modelos: listo (script de Python en {path}; Python: {python}, versión {version})",
			"settings.diagnosticManagerNativeMissing": "Gestor de modelos: programa nativo no encontrado en {path}",
			"settings.diagnosticManagerScriptMissing": "Gestor de modelos: script de Python no encontrado en {path}",
			"settings.diagnosticManagerPythonMissing": "Gestor de modelos: script de Python en {path}, pero no se encontró ningún intérprete de Python 3",
			"settings.diagnosticManagerNoCatalog": "Gestor de modelos: no disponible hasta encontrar el catálogo de modelos",
			"settings.diagnosticManagerUnavailable": "Gestor de modelos: no disponible",
			"settings.diagnosticSetupIssue": "Problema de configuración: {value}",
			"settings.diagnosticIssueNone": "ninguno (listo para dictar)",
			"settings.diagnosticBannerHint": "Copiar un diagnóstico para un informe de error",
			"settings.diagnosticUnsaved": "Los cambios que aún no se han guardado no están incluidos.",
			"settings.diagnosticStale": "Los ajustes han cambiado desde que se copió este diagnóstico. Cópielo de nuevo para obtener un informe actualizado.",
			"settings.diagnosticIssueModelNone": "No hay ningún modelo de voz compatible instalado.",
			"settings.diagnosticIssueModelMissing": "El modelo de voz seleccionado no está instalado en la carpeta de modelos.",
			"settings.diagnosticModelsFolderDefault": "Carpeta de modelos: {value} (carpeta predeterminada junto al programa)",
			"settings.languageCountOne": "{count} idioma",
			"settings.languageCountMany": "{count} idiomas",
			"shortcut.dictate": "Voice CLI: iniciar o detener el dictado",
			"shortcut.undo": "Voice CLI: deshacer la última transcripción"
		};
		//#endregion
		//#region src/client/translations/ja.ts
		const ja = {
			dictate: "Voice CLI で音声入力",
			starting: "マイクを準備しています…",
			recording: "録音中…",
			recordingLeft: "残り {time}",
			pushToTalkHint: "話し終えたらショートカットのキーを離してください。",
			transcribing: "文字起こし中…",
			cancel: "キャンセル",
			stop: "停止して文字起こし",
			discard: "録音を破棄",
			retry: "再試行",
			insert: "挿入",
			openSettings: "設定を開く",
			dismiss: "閉じる",
			undoLast: "最後の文字起こしを元に戻す",
			undoDone: "最後の文字起こしを元に戻しました。",
			undoFailed: "最後の文字起こしを元に戻せませんでした。",
			undoUnavailable: "元に戻す文字起こしはありません。",
			history: "文字起こしの履歴",
			historyEmpty: "まだ文字起こしはありません。音声入力を終了すると、そのテキストがここに、このデバイス内だけに保存されます。",
			historyLocal: "このブラウザー内のこのデバイスにのみ保存されます。ここにあるものがどこかに送信されることはありません。",
			historyClear: "履歴をクリア",
			historyClearConfirm: "すべて消去",
			historyCleared: "履歴をクリアしました。",
			historyCopied: "コピーしました",
			historyCopy: "文字起こしをコピー",
			historyClose: "履歴を閉じる",
			quickOptions: "音声オプション",
			quickOpenFullSettings: "すべての設定を開く",
			quickSaveFailed: "その変更を保存できませんでした。以前の選択が引き続き有効です。",
			quickModelNone: "音声モデルはまだインストールされていません。下のすべての設定を開いてダウンロードしてください。",
			quickModelMissing: "選択した音声モデルはインストールされていません。上の別のモデルを選ぶか、下のすべての設定からダウンロードしてください。",
			quickReadingVoiceNone: "読み上げ音声はまだインストールされていません。下のすべての設定を開いてダウンロードしてください。",
			quickReadingVoiceMissing: "選択した読み上げ音声はインストールされていません。上の別の音声を選ぶか、下のすべての設定からダウンロードしてください。",
			"install.title": "音声入力の前に audio.cpp をインストール",
			"install.body": "Voice CLI はローカル音声認識に audio.cpp を使用します。audio.cpp と音声モデルは同梱されていません。公式の最新リリースをダウンロードしてアーカイブ全体を展開し、そのフォルダーをプログラムの隣に置いてください。",
			"install.windows": "Windows 版をダウンロード",
			"install.macos": "macOS 版をダウンロード",
			"install.linux": "Linux 版をダウンロード",
			"install.pickHeading": "どのファイルをダウンロードしますか？ 省略記号にはバージョン番号が入ります。",
			"install.exampleWindows": "Windows x64（もっとも簡単・CPU）",
			"install.exampleWindowsCuda": "Windows x64（NVIDIA GPU）",
			"install.exampleMacApple": "macOS（Apple silicon）",
			"install.exampleMacIntel": "macOS（Intel）",
			"install.exampleLinux": "Linux x64（もっとも簡単・CPU）",
			"install.hint": "名前の途中に bin が含まれるファイルをダウンロードしてください（上の例を参照）。lib を含むファイルは開発者用のライブラリであり、プログラム本体ではありません。CUDA を使う場合は bin と対応する cudart の両方のアーカイブをダウンロードし、同じフォルダーに展開してください。アーカイブ全体を展開し、そのフォルダーをプログラムの隣に置きます。",
			setupChecking: "音声設定を確認しています…",
			setupNeeded: "音声入力には簡単な設定が必要です。プラグインの設定で audio.cpp プログラムとインストール済みの音声モデルを選択してください。",
			setupManual: "「プラグイン」ページを開き、Voice CLI を選んで設定を完了してください。",
			busy: "別の音声入力が実行中です。",
			empty: "音声を認識できませんでした。もう一度お試しください。",
			tooShort: "短すぎます。少し長く話してから停止してください。",
			tooLong: "録音が長すぎます。音声入力は {minutes} 分以内にしてください。",
			timeout: "文字起こしに時間がかかりすぎたため停止しました。より短い音声入力か、設定でより高速なモデル／バックエンドをお試しください。",
			failed: "文字起こしに失敗しました。音声設定を確認してもう一度お試しください。",
			failedLong: "文字起こしに失敗しました。音声モデルによってはこれほど長い録音を扱えない場合があります。より短い音声入力か、設定で別のモデルをお試しください。",
			modelMissing: "選択した音声モデルは利用できなくなりました。設定で選び直してください。",
			backendMissing: "選択した計算バックエンドは利用できません。設定で別のものを選んでください。",
			permission: "マイクへのアクセスがブロックされました。ブラウザーまたはシステム設定で DeepSeek Harness のマイクアクセスを許可してから、もう一度お試しください。",
			noDevice: "マイクが見つかりません。マイクを接続してもう一度お試しください。",
			insecure: "マイクには安全なページが必要です。DeepSeek Harness を localhost または HTTPS で開いてから、もう一度お試しください。",
			captureFailed: "音声を録音できませんでした。もう一度お試しください。",
			decodeFailed: "録音を処理できませんでした。もう一度お試しください。",
			interrupted: "マイクが予期せず停止しました。もう一度お試しください。",
			conflict: "話している間に下書きが変更されました。文字起こしを挿入するか破棄してください。",
			noConnection: "音声サービスから応答がありません。もう一度お試しください。",
			listen: "下書きを聞く",
			listenMessage: "このメッセージを聞く",
			speaking: "読み上げ音声を準備中…",
			playing: "読み上げ中…",
			stopListening: "読み上げを停止",
			listenEmpty: "まず何か書いてから、読み上げを聞いてください。",
			listenNoModel: "読み上げには読み上げ音声モデルが必要です。プラグイン設定でダウンロードしてから聞き直してください。",
			listenSetupNeeded: "読み上げには audio.cpp プログラムの設定が必要です。プラグイン設定で選択してください。",
			listenNoText: "このメッセージのテキストが見つかりませんでした。",
			listenFailed: "読み上げに失敗しました。設定で読み上げ音声を確認して再試行してください。",
			listenTooLong: "このテキストは一度に読み上げるには長すぎます。短くして再試行してください。",
			listenTimeout: "読み上げに時間がかかりすぎたため停止しました。短いテキストでお試しください。",
			autoReadFailed: "文字起こしは挿入されましたが、読み上げに失敗しました。",
			"settings.readingVoiceLabel": "読み上げ音声",
			"settings.readingVoiceAuto": "自動",
			"settings.readingVoiceHelp": "テキストを読み上げる音声 — 下書きの再生ボタンとアシスタントメッセージの再生アクションです。読み上げはこのコンピューター上でのみ行われ、クラウドに送信されません。自動ではおすすめのインストール済み読み上げ音声が選ばれます。再生ごとに音声モデルが起動し直すため、開始まで数秒かかります。",
			"settings.readingVoiceAutoCurrent": "現在使用中: {model}。",
			"settings.readingVoiceExplicitMissing": "選択した読み上げ音声はこのモデルフォルダーにインストールされていません。別のものを選ぶか、下でダウンロードしてください。",
			"settings.readingVoiceNone": "読み上げ音声はまだインストールされていません。下でダウンロードしてください。",
			"settings.voiceLabel": "音声",
			"settings.voiceAuto": "モデルの既定",
			"settings.voiceHelp": "選択した読み上げモデルの組み込み音声。別の音声にしない場合はモデルの既定のままにしてください。",
			"settings.readingLanguageLabel": "読み上げ言語",
			"settings.readingLanguageHelp": "読み上げるテキストの言語。自動では選択した音声に任せます。音声によっては、明示した言語が音声と一致する必要があります。",
			"settings.ttsDownloadHeading": "読み上げ音声を取得",
			"settings.ttsDownloadIntro": "audio.cpp のカタログからテキスト読み上げ音声をダウンロードします。音声モデルのように上のモデルフォルダーに保存され、このコンピューター上でのみ実行されます。",
			"settings.ttsDownloadLabel": "ダウンロードする読み上げ音声",
			"settings.ttsDownloadButton": "読み上げ音声をダウンロード",
			"settings.ttsDownloadDone": "{model} の準備ができ、選択されました。",
			"settings.ttsDownloadNone": "この audio.cpp インストールでは追加の読み上げ音声は案内されていません。",
			"settings.ttsInstalledHeading": "インストール済みの読み上げ音声",
			"settings.ttsInstalledIntro": "すでにこのコンピューターにある読み上げ音声です。削除するとファイルが消え、容量が空きます。",
			"settings.ttsModelInUse": "使用中の読み上げ音声です。削除するには、まず上の「読み上げ音声」で「自動」（または別の音声）を選んでください。",
			"settings.diagnosticTtsModels": "読み上げ音声: {installed} 件インストール済み; {downloadable} 件ダウンロード可能",
			"settings.diagnosticTtsModel": "使用中の読み上げ音声: {value}",
			"settings.diagnosticTtsModelAuto": "使用中の読み上げ音声: {model}（自動選択）",
			"settings.diagnosticTtsModelNamed": "使用中の読み上げ音声: {model}",
			"settings.heading": "音声入力",
			"settings.intro": "ローカルの audio.cpp モデルを使って、話した内容をチャットの下書きに編集可能なテキストとして入力します。クラウドには何も送信されません。",
			"settings.shortcutHint": "音声入力の開始・停止、取り消しをキーボードから実行できます。Voice CLI の 2 つのコマンドは DSH の「キーボードショートカット」ダイアログで変更できます。",
			"settings.shortcutAction": "キーボードショートカットを開く",
			"settings.shortcutUnavailable": "ここから DSH のキーボードショートカットを開けませんでした。DSH の設定から開いてください。",
			"settings.cliLabel": "audio.cpp プログラム",
			"settings.cliPlaceholder": "audiocpp_cli.exe への完全なパス",
			"settings.cliHelp": "このコンピューターにインストールされている audio.cpp のコマンドラインプログラム（Windows は audiocpp_cli.exe、macOS と Linux は audiocpp_cli）。",
			"settings.chooseProgram": "プログラムを選択…",
			"settings.cliDetect": "自動検出",
			"settings.cliDetecting": "検出中…",
			"settings.cliDetectNotFound": "audio.cpp プログラムが自動で見つかりませんでした。フルパスを入力するか、プログラムを選択してください。",
			"settings.cliDetectFailed": "audio.cpp プログラムを検索できませんでした。再試行してください。",
			"settings.cliDetectHelp": "プログラムの場所がわかりませんか？「自動検出」を選ぶと、このコンピューターの通常の場所から検索します。",
			"settings.pastePath": "パスを貼り付け",
			"settings.pasteFailed": "クリップボードを読み取れませんでした。入力欄をクリックして Ctrl+V（macOS では ⌘V）を押してください。",
			"settings.browseFolder": "フォルダーを選択…",
			"settings.browseCliFailed": "フォルダー選択を開けませんでした。もう一度お試しください。",
			"filePicker.title": "audio.cpp プログラムを選択",
			"filePicker.pathLabel": "現在のフォルダー",
			"filePicker.up": "親フォルダー",
			"filePicker.drive": "ドライブ",
			"filePicker.loading": "フォルダーを読み込んでいます…",
			"filePicker.empty": "このフォルダーにはサブフォルダーもプログラムもありません。",
			"filePicker.truncated": "項目が多すぎてすべて表示できません。より絞り込んだフォルダーを選択してください。",
			"filePicker.loadError": "このフォルダーを開けませんでした。もう一度試すか、別のフォルダーを選択してください。",
			"filePicker.choose": "このプログラムを選択",
			"settings.modelsRootLabel": "モデルフォルダー",
			"settings.modelsRootPlaceholder": "audio.cpp インストール内のモデルフォルダー",
			"settings.modelsRootHelp": "ダウンロードした音声モデルの保存先。空欄にするとプログラムの隣の models フォルダーを使います。",
			"settings.modelLabel": "音声モデル",
			"settings.modelAuto": "自動",
			"settings.modelHelp": "音声をテキストに変換するモデル。自動では、おすすめのインストール済みモデルを選びます。",
			"settings.modelAutoCurrent": "現在 {model} を使用しています。",
			"settings.modelExplicitMissing": "選択したモデルはこのモデルフォルダーにインストールされていません。別のモデルを選ぶか、下からダウンロードしてください。",
			"settings.modelNone": "互換性のある音声モデルがまだインストールされていません。下からダウンロードしてください。",
			"settings.languageLabel": "言語",
			"settings.languageAuto": "自動",
			"settings.languageHelp": "話す言語。自動ではモデルが判別します。言語を指定すると精度が上がる場合があります。",
			"settings.languageAutomaticOnly": "このモデルは話す言語を自動的に判別します。",
			"settings.backendLabel": "計算バックエンド",
			"settings.backendAuto": "自動",
			"settings.backendAutoCurrent": "現在 {backend} を使用しています。",
			"settings.backendHelp": "モデルを実行する場所。自動では利用可能な最速のデバイスを優先します。",
			"settings.advanced": "詳細設定",
			"settings.dictationModeLabel": "音声入力ショートカットの使い方",
			"settings.dictationModeToggle": "1回押して開始、もう1回押して停止",
			"settings.dictationModePushToTalk": "長押しして話し、離して文字起こし",
			"settings.dictationModeHelp": "「長押しして話し」では、話している間、音声入力のショートカットを押し続け、メインキーを離すと文字起こしされます。離したことが検出されない場合（ウィンドウのフォーカスが外れた場合など）は、停止ボタンを使うか、引き続き適用される最大録音時間が使われます。",
			"settings.silenceStopLabel": "無音で録音を停止",
			"settings.silenceStopOff": "オフ（手動で停止）",
			"settings.silenceStop1Second": "1秒の無音の後",
			"settings.silenceStop2Seconds": "2秒の無音の後",
			"settings.silenceStop3Seconds": "3秒の無音の後",
			"settings.silenceStop5Seconds": "5秒の無音の後",
			"settings.silenceStopHelp": "デフォルトではオフです。録音は停止するまで（または最大長に達するまで）続きます。オンにすると、話した区間ごとに一時停止のたびに文字起こしされて挿入され、言葉のない2回目の無音区間の後に録音が自動で停止します。マイクボタンとトグル式の音声入力に適用され、プッシュトゥトークはキーを離すと停止します。文の途中の間も、選んだ長さまでは安全です。",
			"settings.silenceStopPushToTalkHelp": "切り替えモードでのみ利用できます。プッシュ・トゥ・トークではショートカットを離すと音声入力が終了するため、沈黙による停止は適用されません。設定は保持され、切り替えモードに戻すと再び適用されます。",
			"settings.silenceStopHelpVadReady": "音声検出モデルがインストールされています。言葉の前後の無音も文字起こし前に取り除かれるため、音声入力の開始が少し速くなります。検出に失敗した場合は、録音をそのまま文字起こしします。",
			"settings.silenceStopHelpVadMissing": "自動停止はモデルなしでも機能しますが、言葉の周りの無音を取り除くには小さな音声検出モデルが必要です。一度ダウンロードすれば音声入力が少し速くなります。なしでは録音は話したまま文字起こしされます。",
			"settings.silenceStopHelpVadUnavailable": "お使いの audio.cpp のバージョンにはカタログに音声検出モデルがありません。そのため録音はそのまま文字起こしされます。自動停止は引き続き機能します。新しい audio.cpp リリースで追加されます。",
			"settings.silenceStopVadDownloadButton": "音声検出モデルをダウンロード",
			"settings.silenceStopVadReady": "{model} の準備ができました。言葉の周りの無音は文字起こしの前に取り除かれます。",
			"settings.diagnosticSilenceStop": "無音で停止: {value}",
			"settings.diagnosticVadModel": "音声検出モデル: {value}",
			"settings.autoReadAfterInsertLabel": "挿入後に文字起こしを読み上げる",
			"settings.autoReadAfterInsertHelp": "デフォルトではオフです。オンにすると、ディクテーションが終わり次第、挿入されたばかりのテキストが読み上げられます。追加のクリックは不要で、下書き全体ではなく挿入されたテキストだけが読み上げられます。読み上げのたびに読み上げ音声が再読み込みされるため、開始まで数秒かかります。新しいディクテーションを開始したり、別の場所で聞いたりすると読み上げは停止します。読み上げ音声がインストールされていない場合や読み上げに失敗した場合は、ディクテーションは通常どおりに終わります。",
			"settings.autoReadAfterInsertHelpNoVoice": "読み上げ音声はまだインストールされていません。下の「読み上げ音声を取得」からダウンロードするまでは、何も読み上げられません。",
			"settings.autoReadAssistantRepliesLabel": "アシスタントの返信を自動的に読み上げる",
			"settings.autoReadAssistantRepliesHelp": "デフォルトではオフです。オンにすると、アシスタントの返信が終わり次第、追加のクリックなしで読み上げられます。読み上げられるのは最終的な返信テキストのみで、その上の思考やツール呼び出しが読み上げられることはありません。すでに会話にある返信が読み上げられることはなく、スクロールして戻った古い返信も同様です。このページを開いている間に終わった返信だけが読み上げられます。上記の読み上げ範囲にアシスタントの返信が含まれている必要があります。ディクテーション中や別の読み上げ中は読み上げられず、新しいディクテーションを始めると読み上げは停止します。読み上げ音声がインストールされていない場合や、返信が長すぎる場合は、何も読み上げられず、会話は通常どおり続きます。読み上げのたびに読み上げ音声が再読み込みされるため、開始まで数秒かかります。",
			"settings.autoReadAssistantRepliesHelpNoVoice": "読み上げ音声はまだインストールされていません。下の「読み上げ音声を取得」からダウンロードするまでは、何も読み上げられません。",
			"settings.readingScopeLabel": "読み上げ範囲",
			"settings.readingScopeHelp": "コンポーザーの「聞く」ボタンと挿入後の自動読み上げは下書きに含まれます。アシスタントの返信にある「聞く」ボタンは返信に含まれます。",
			"settings.readingScopeBoth": "両方",
			"settings.readingScopeDraft": "チャットの下書きのみ",
			"settings.readingScopeAssistant": "アシスタントの返信のみ",
			"settings.diagnosticAutoReadAfterInsert": "挿入後の文字起こしの読み上げ: {value}",
			"settings.diagnosticAutoReadAssistantReplies": "アシスタントの返信の自動読み上げ: {value}",
			"settings.diagnosticReadingScope": "読み上げ範囲: {value}",
			"settings.maxDurationLabel": "最大録音時間",
			"settings.maxDurationHelp": "1 回の音声入力の最大時間です。この時間で録音はきれいに停止し、録音した内容が文字起こしされます。長い音声入力ほど文字起こしにも時間がかかります。また、モデルによっては非常に長い録音で精度が低下する場合があります。",
			"settings.maxDuration2Minutes": "2 分",
			"settings.maxDuration5Minutes": "5 分",
			"settings.maxDuration10Minutes": "10 分",
			"settings.persistentServerLabel": "永続的な audio.cpp サーバーを使う",
			"settings.persistentServerOn": "オン",
			"settings.persistentServerOff": "オフ",
			"settings.persistentServerHelp": "音声モデルをディクテーションの間も読み込んだままにします。次のディクテーションがほぼ即座に始まります。DeepSeek Harness を開いている間、メモリ使用量も増えます。問題が起きた場合は、自動的に標準の方法に戻ります。",
			"settings.persistentServerReady": "音声モデルの準備ができました。次のディクテーションはほぼ即座に始まります。",
			"settings.persistentServerFailed": "現在、音声モデルを準備しておくことができません。ディクテーションは標準の方法を使用します。",
			"settings.idleUnloadLabel": "使っていないときは音声モデルを解放する",
			"settings.idleUnloadNever": "しない（読み込んだまま）",
			"settings.idleUnload1Minute": "1分後",
			"settings.idleUnload5Minutes": "5分後",
			"settings.idleUnload10Minutes": "10分後",
			"settings.idleUnload30Minutes": "30分後",
			"credits.poweredBy": "基盤は",
			"credits.createdBy": "作成者は",
			"credits.starPlugin": "GitHub で Voice CLI にスターを付ける",
			"settings.idleUnloadHelp": "音声入力をしない時間がこの長さになったら、音声モデルが使っているメモリを解放します。準備モードはオンのままです。次の音声入力ではモデルを読み直す分、少し時間がかかります。",
			"settings.idleUnloadHelpOff": "上の永続サーバーがオンのときにだけ使えます。",
			"settings.pythonLabel": "ダウンロード用 Python",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "モデルのダウンロードにのみ使う任意の Python 3 プログラム。",
			"settings.managerLabel": "モデルマネージャー",
			"settings.managerPlaceholder": "プログラムの隣の audiocpp_model_manager または tools/model_manager_v2.py",
			"settings.managerHelp": "audio.cpp のモデルマネージャーへの任意のパス。audiocpp_model_manager プログラムか model_manager_v2.py スクリプトを指定してください。空欄にするとプログラムの隣のコピーを使います。",
			"settings.save": "設定を保存",
			"settings.saving": "保存中…",
			"settings.saved": "設定を保存しました。",
			"settings.saveFailed": "設定を保存できませんでした。もう一度お試しください。",
			"settings.downloadBusySave": "モデルをダウンロード中です。変更はダウンロード完了後に保存されます。",
			"settings.readOnly": "このプロファイルでは設定は読み取り専用です。",
			"settings.cliFound": "audio.cpp {version} を検出しました。",
			"settings.cliMissing": "このパスに audio.cpp プログラムは見つかりませんでした。",
			"settings.cliNotConfigured": "audio.cpp プログラムのパスを入力してください。",
			"settings.cliError": "audio.cpp プログラムを起動できませんでした。パスを確認してもう一度お試しください。",
			"settings.catalogMissing": "audio.cpp のモデルカタログが見つかりません。model_specs がプログラムの隣、またはモデルフォルダーの上にあるか確認してください。",
			"settings.backendUnavailable": "選択した計算バックエンドはこのコンピューターでは利用できません。",
			"settings.downloadHeading": "音声モデルを取得",
			"settings.downloadIntro": "audio.cpp のカタログから音声認識モデルをダウンロードします。モデルは上のモデルフォルダーに保存されます。",
			"settings.downloadLabel": "ダウンロードするモデル",
			"settings.downloadButton": "モデルをダウンロード",
			"settings.downloading": "{model} をダウンロード中…",
			"settings.downloadingUnknown": "モデルをダウンロード中…",
			"settings.downloadCancel": "ダウンロードをキャンセル",
			"settings.downloadDone": "{model} の準備ができ、選択されました。",
			"settings.downloadFailed": "モデルのダウンロードに失敗しました。接続を確認してもう一度お試しください。",
			"settings.downloadAlreadyRunning": "別のモデルをダウンロード中です。",
			"settings.downloadCancelled": "ダウンロードをキャンセルしました。",
			"settings.downloadNone": "この audio.cpp インストールには、他に互換性のあるモデルはありません。",
			"settings.downloadUnavailableManager": "アプリからのダウンロードには audio.cpp のモデルマネージャーが必要です。完全な audio.cpp リリースをインストールするか、「詳細設定」で場所を指定してください。",
			"settings.downloadUnavailablePython": "アプリからのダウンロードにはネイティブのモデルマネージャーか Python 3 が必要です。どちらかをインストールするか、「詳細設定」で Python の場所を指定してください。",
			"settings.downloadPythonLink": "python.org から Python をダウンロード",
			"settings.guidedInstallPython": "ガイド付きセッションで Python をインストール",
			"settings.guidedInstallAudioCpp": "ガイド付きセッションで audio.cpp をインストール",
			"settings.guidedSessionOpened": "インストール手順がメッセージ入力欄に入った新しいセッションが開きました。内容を確認して送信してください。送信するまでは何も実行されません。",
			"settings.guidedPromptCopied": "ここからはセッションを開けませんでした。インストール手順をコピーしました。新しいチャットに貼り付けて開始してください。",
			"settings.guidedPromptReady": "ここからはセッションを開けませんでした。下の手順を新しいチャットにコピーして開始してください。",
			"settings.downloadUnavailableCatalog": "ダウンロードには audio.cpp のモデルカタログが必要です。プログラムの隣に model_specs フォルダーがあるか確認してください。",
			"settings.installedHeading": "インストール済みの音声モデル",
			"settings.installedIntro": "このコンピューターにすでに保存されている音声モデルです。削除するとファイルが消え、使用していた容量が空きます。",
			"settings.modelSizeOnDisk": "このコンピューターで {size}",
			"settings.removeModel": "削除",
			"settings.removeConfirm": "{model} を削除しますか？ファイルはこのコンピューターから削除され、{size} の空きが増えます。",
			"settings.removeConfirmNoSize": "{model} を削除しますか？ファイルはこのコンピューターから削除されます。",
			"settings.removeConfirmButton": "モデルを削除",
			"settings.modelInUse": "使用中のモデルです。削除するには、まず上で「自動」（または別のモデル）を選んでください。",
			"settings.modelRemoved": "{model} を削除しました。",
			"settings.modelRemovedFreed": "{model} を削除しました。{size} の空きが増えました。",
			"settings.modelRemoveFailed": "{model} を削除できませんでした。もう一度お試しください。",
			"settings.modelActiveCannotRemove": "そのモデルは現在選択されています。上で「自動」を選んでから削除してください。",
			"settings.downloadNeedsSize": "このモデルには約 {size} の空き容量が必要です。",
			"settings.downloadSpaceFree": "モデルの保存場所には {free} の空きがあります。",
			"settings.downloadInsufficientSpace": "空き容量が不足しています。このモデルには約 {size} が必要ですが、モデルの保存場所の空きは {free} のみです。別のモデルを削除するか、空き容量を増やしてからもう一度お試しください。",
			"settings.downloadInsufficientSpaceShort": "モデルの保存場所の空き容量が不足しています。別のモデルを削除するか、空き容量を増やしてからもう一度お試しください。",
			"settings.loading": "音声設定を確認しています…",
			"settings.loadError": "音声設定を読み込めませんでした。",
			"settings.retry": "再試行",
			"settings.ready": "チャットの入力欄から音声入力できます。",
			"settings.notReady": "下の設定を完了すると音声入力を有効にできます。",
			"settings.diagnosticCopy": "診断をコピー",
			"settings.diagnosticHeading": "Voice CLI 診断",
			"settings.diagnosticHint": "バグレポート用です。ボタンをクリックするとテキストがコピーされ、下に表示されます。プレビューはコピーされた内容そのものなので、貼り付ける前に確認してください。ページ上の保存済み設定から作成され、プラグインバージョンと設定状態（audio.cpp プログラムと計算バックエンド、モデルカタログ、モデル、モデルフォルダー、モデルマネージャーと Python、現在のセットアップの問題）が含まれます。それ以外（文字起こしや音声）は含まれません。パスが含まれます（ユーザー名が表示される場合があります）。共有したくない内容は貼り付けたテキストから削除してください。",
			"settings.diagnosticCopied": "診断をコピーしました。必要に応じてプレビューを確認し、バグレポートに貼り付けてください。",
			"settings.diagnosticCopyFailed": "自動でコピーできませんでした。下の診断テキストを選択して手動でコピーしてください。",
			"settings.diagnosticNone": "なし",
			"settings.diagnosticPlugin": "プラグインバージョン: {version}",
			"settings.diagnosticCliPath": "audio.cpp プログラムのパス: {value}",
			"settings.diagnosticCliDetected": "検出されたが保存されていない audio.cpp プログラム: {path}（バージョン {version}）",
			"settings.diagnosticBackends": "利用可能な計算バックエンド: {value}",
			"settings.diagnosticActiveBackend": "アクティブな計算バックエンド: {value}",
			"settings.diagnosticCatalog": "モデルカタログ: {value}",
			"settings.diagnosticFound": "見つかりました",
			"settings.diagnosticNotFound": "見つかりません",
			"settings.diagnosticModels": "インストール済みモデル: {installed} 件; ダウンロード可能なモデル: {downloadable} 件",
			"settings.diagnosticModel": "使用中のモデル: {value}",
			"settings.diagnosticModelAuto": "使用中のモデル: {model}（自動選択）",
			"settings.diagnosticModelNamed": "使用中のモデル: {model}",
			"settings.diagnosticModelsFolder": "モデルフォルダー: {value}",
			"settings.diagnosticServer": "永続的な audio.cpp サーバー：{value}",
			"settings.diagnosticServerOff": "オフ（ディクテーションごとに audiocpp_cli を起動）",
			"settings.diagnosticServerReady": "オン、読み込み済みで準備完了",
			"settings.diagnosticServerStopped": "オン、まだ起動していません（次のディクテーションで起動）",
			"settings.diagnosticServerStarting": "オンで起動中",
			"settings.diagnosticServerFailed": "オンだが現在利用不可（標準のディクテーションを使用）",
			"settings.diagnosticManagerReady": "モデルマネージャー: 準備完了",
			"settings.diagnosticManagerNativeReady": "モデルマネージャー: 準備完了（ネイティブプログラム: {path}）",
			"settings.diagnosticManagerPythonReady": "モデルマネージャー: 準備完了（Python スクリプト: {path}; Python: {python}、バージョン {version}）",
			"settings.diagnosticManagerNativeMissing": "モデルマネージャー: ネイティブプログラムが {path} に見つかりません",
			"settings.diagnosticManagerScriptMissing": "モデルマネージャー: Python スクリプトが {path} に見つかりません",
			"settings.diagnosticManagerPythonMissing": "モデルマネージャー: Python スクリプトは {path} にありますが、Python 3 インタープリターが見つかりませんでした",
			"settings.diagnosticManagerNoCatalog": "モデルマネージャー: モデルカタログが見つかるまで利用できません",
			"settings.diagnosticManagerUnavailable": "モデルマネージャー: 利用できません",
			"settings.diagnosticSetupIssue": "セットアップの問題: {value}",
			"settings.diagnosticIssueNone": "なし（音声入力の準備完了）",
			"settings.diagnosticBannerHint": "バグレポート用の診断をコピー",
			"settings.diagnosticUnsaved": "まだ保存されていない変更は含まれません。",
			"settings.diagnosticStale": "この診断のコピー後に設定が変更されました。最新情報で再度コピーしてください。",
			"settings.diagnosticIssueModelNone": "互換性のある音声モデルがインストールされていません。",
			"settings.diagnosticIssueModelMissing": "選択された音声モデルはモデルフォルダーにインストールされていません。",
			"settings.diagnosticModelsFolderDefault": "モデルフォルダー: {value}（プログラムの横にあるデフォルトフォルダー）",
			"settings.languageCountOne": "{count} 言語",
			"settings.languageCountMany": "{count} 言語",
			"shortcut.dictate": "Voice CLI：音声入力の開始／停止",
			"shortcut.undo": "Voice CLI：最後の文字起こしを元に戻す"
		};
		//#endregion
		//#region src/client/translations/pt.ts
		const pt = {
			dictate: "Ditar com o Voice CLI",
			starting: "Preparando o microfone…",
			recording: "Gravando…",
			recordingLeft: "faltam {time}",
			pushToTalkHint: "Solte a tecla do atalho quando terminar de falar.",
			transcribing: "Transcrevendo…",
			cancel: "Cancelar",
			stop: "Parar e transcrever",
			discard: "Descartar gravação",
			retry: "Tentar novamente",
			insert: "Inserir",
			openSettings: "Abrir configurações",
			dismiss: "Fechar",
			undoLast: "Desfazer última transcrição",
			undoDone: "Última transcrição desfeita.",
			undoFailed: "Não foi possível desfazer a última transcrição.",
			undoUnavailable: "Não há transcrição para desfazer.",
			history: "Histórico de transcrições",
			historyEmpty: "Ainda não há transcrições. Quando terminar um ditado, o texto ficará guardado aqui, só neste dispositivo.",
			historyLocal: "Guardado apenas neste navegador, neste dispositivo. Nada disto é enviado para lado nenhum.",
			historyClear: "Limpar histórico",
			historyClearConfirm: "Apagar tudo",
			historyCleared: "Histórico limpo.",
			historyCopied: "Copiado",
			historyCopy: "Copiar transcrição",
			historyClose: "Fechar histórico",
			quickOptions: "Opções de voz",
			quickOpenFullSettings: "Abrir as configurações completas",
			quickSaveFailed: "Não foi possível salvar essa alteração. Sua escolha anterior continua valendo.",
			quickModelNone: "Nenhum modelo de voz instalado ainda. Abra as configurações completas abaixo para baixar um.",
			quickModelMissing: "O modelo de voz selecionado não está instalado. Escolha outro acima ou baixe-o nas configurações completas abaixo.",
			quickReadingVoiceNone: "Nenhuma voz de leitura instalada ainda. Abra as configurações completas abaixo para baixar uma.",
			quickReadingVoiceMissing: "A voz de leitura selecionada não está instalada. Escolha outra acima ou baixe-a nas configurações completas abaixo.",
			"install.title": "Antes de ditar: instale o audio.cpp",
			"install.body": "O Voice CLI usa o audio.cpp para reconhecimento de fala local. O audio.cpp e os modelos de fala não estão incluídos: baixe a versão oficial mais recente, extraia o arquivo completo e mantenha as pastas dele ao lado do programa.",
			"install.windows": "Baixar para Windows",
			"install.macos": "Baixar para macOS",
			"install.linux": "Baixar para Linux",
			"install.pickHeading": "Qual arquivo baixar? As reticências representam o número da versão.",
			"install.exampleWindows": "Windows x64, o mais simples (CPU)",
			"install.exampleWindowsCuda": "Windows x64 com GPU NVIDIA",
			"install.exampleMacApple": "macOS, Apple silicon",
			"install.exampleMacIntel": "macOS, Intel",
			"install.exampleLinux": "Linux x64, o mais simples (CPU)",
			"install.hint": "Baixe um arquivo cujo nome contenha bin, como nos exemplos acima. Arquivos com lib são bibliotecas para desenvolvedores, não o programa. Para CUDA, baixe o arquivo bin e o arquivo cudart correspondente e extraia ambos na mesma pasta. Extraia o arquivo completo e mantenha suas pastas ao lado do programa.",
			"credits.poweredBy": "Desenvolvido com",
			"credits.createdBy": "criado por",
			"credits.starPlugin": "Dar uma estrela ao Voice CLI no GitHub",
			setupChecking: "Verificando a configuração de voz…",
			setupNeeded: "O ditado por voz precisa de uma configuração rápida. Escolha o programa audio.cpp e um modelo de fala instalado nas configurações do plugin.",
			setupManual: "Abra a página Plugins e escolha Voice CLI para concluir a configuração.",
			busy: "Outro ditado já está em andamento.",
			empty: "Nenhuma fala foi reconhecida. Tente novamente.",
			tooShort: "Foi curto demais. Fale um pouco mais e depois pare.",
			tooLong: "A gravação ficou longa demais. Mantenha os ditados abaixo de {minutes} minutos.",
			timeout: "A transcrição demorou demais e foi interrompida. Tente um ditado mais curto, ou um modelo ou backend mais rápido nas configurações.",
			failed: "A transcrição falhou. Verifique as configurações de voz e tente novamente.",
			failedLong: "A transcrição falhou. Alguns modelos de fala não lidam com gravações tão longas; tente um ditado mais curto ou outro modelo nas configurações.",
			modelMissing: "O modelo de fala selecionado não está mais disponível. Escolha-o novamente nas configurações.",
			backendMissing: "O backend de processamento escolhido não está disponível. Escolha outro nas configurações.",
			permission: "O acesso ao microfone foi bloqueado. Permita o acesso ao microfone do DeepSeek Harness no navegador ou nas configurações do sistema e tente novamente.",
			noDevice: "Nenhum microfone foi encontrado. Conecte um e tente novamente.",
			insecure: "O microfone requer uma página segura. Abra o DeepSeek Harness em localhost ou via HTTPS e tente novamente.",
			captureFailed: "Não foi possível gravar o áudio. Tente novamente.",
			decodeFailed: "Não foi possível processar a gravação. Tente novamente.",
			interrupted: "O microfone parou inesperadamente. Tente novamente.",
			conflict: "O rascunho mudou enquanto você falava. Insira a transcrição ou descarte-a.",
			noConnection: "O serviço de voz não respondeu. Tente novamente.",
			listen: "Ouvir o rascunho",
			listenMessage: "Ouvir esta mensagem",
			speaking: "Preparando a voz de leitura…",
			playing: "Lendo em voz alta…",
			stopListening: "Parar a leitura",
			listenEmpty: "Escreva algo primeiro e depois ouça-o lido em voz alta.",
			listenNoModel: "A leitura em voz alta precisa de um modelo de voz de leitura. Baixe um nas configurações do plugin e ouça novamente.",
			listenSetupNeeded: "A leitura em voz alta precisa primeiro da configuração do programa audio.cpp. Escolha-o nas configurações do plugin.",
			listenNoText: "Não foi possível encontrar o texto desta mensagem para ler.",
			listenFailed: "A leitura em voz alta falhou. Verifique a voz de leitura nas configurações e tente novamente.",
			listenTooLong: "Este texto é longo demais para ser lido de uma vez. Encurte-o e tente novamente.",
			listenTimeout: "A leitura em voz alta demorou demais e foi interrompida. Tente um texto mais curto.",
			autoReadFailed: "A transcrição foi inserida, mas a leitura em voz alta falhou.",
			"settings.readingVoiceLabel": "Voz de leitura",
			"settings.readingVoiceAuto": "Automática",
			"settings.readingVoiceHelp": "A voz que lê os textos em voz alta — o botão de escuta do rascunho e a ação de escuta nas mensagens do assistente. A leitura fica neste computador; nada é enviado para a nuvem. Automática escolhe uma voz de leitura instalada recomendada. Cada leitura inicia o modelo de voz novamente: aguarde alguns segundos antes de começar.",
			"settings.readingVoiceAutoCurrent": "Em uso atualmente: {model}.",
			"settings.readingVoiceExplicitMissing": "A voz de leitura selecionada não está instalada nesta pasta de modelos. Escolha outra ou baixe-a abaixo.",
			"settings.readingVoiceNone": "Nenhuma voz de leitura instalada ainda. Baixe uma abaixo.",
			"settings.voiceLabel": "Voz",
			"settings.voiceAuto": "Padrão do modelo",
			"settings.voiceHelp": "A voz integrada do modelo de leitura selecionado. Deixe o padrão do modelo se não quiser outra voz.",
			"settings.readingLanguageLabel": "Idioma de leitura",
			"settings.readingLanguageHelp": "O idioma do texto lido. Automática deixa a voz selecionada decidir; com algumas vozes, um idioma explícito precisa corresponder à voz.",
			"settings.ttsDownloadHeading": "Obter uma voz de leitura",
			"settings.ttsDownloadIntro": "Baixe uma voz de leitura de texto para fala do catálogo do audio.cpp. Como o modelo de voz, ela fica na pasta de modelos acima e roda só neste computador.",
			"settings.ttsDownloadLabel": "Voz de leitura para baixar",
			"settings.ttsDownloadButton": "Baixar voz de leitura",
			"settings.ttsDownloadDone": "{model} está pronta e selecionada.",
			"settings.ttsDownloadNone": "Esta instalação do audio.cpp não oferece outra voz de leitura.",
			"settings.ttsInstalledHeading": "Vozes de leitura instaladas",
			"settings.ttsInstalledIntro": "Vozes de leitura já neste computador. Remover uma apaga seus arquivos e libera o espaço que ela ocupa.",
			"settings.ttsModelInUse": "Voz de leitura ativa. Para removê-la, escolha primeiro “Automática” (ou outra voz) em “Voz de leitura” acima.",
			"settings.diagnosticTtsModels": "Vozes de leitura: {installed} instaladas; {downloadable} para baixar",
			"settings.diagnosticTtsModel": "Voz de leitura em uso: {value}",
			"settings.diagnosticTtsModelAuto": "Voz de leitura em uso: {model} (escolhida automaticamente)",
			"settings.diagnosticTtsModelNamed": "Voz de leitura em uso: {model}",
			"settings.heading": "Ditado por voz",
			"settings.intro": "Transforme o que você fala em texto editável no rascunho do chat com um modelo local do audio.cpp. Nada é enviado para a nuvem.",
			"settings.shortcutHint": "Inicie, pare ou desfaça o ditado pelo teclado. Os dois comandos do Voice CLI podem ser alterados na caixa de diálogo Atalhos de teclado do DSH.",
			"settings.shortcutAction": "Abrir atalhos de teclado",
			"settings.shortcutUnavailable": "Não foi possível abrir os atalhos de teclado do DSH aqui. Abra-os nas configurações do DSH.",
			"settings.cliLabel": "Programa audio.cpp",
			"settings.cliPlaceholder": "Caminho completo para audiocpp_cli.exe",
			"settings.cliHelp": "O programa de linha de comando do audio.cpp instalado neste computador (audiocpp_cli.exe no Windows, audiocpp_cli no macOS e Linux).",
			"settings.chooseProgram": "Escolher programa…",
			"settings.cliDetect": "Detetar automaticamente",
			"settings.cliDetecting": "A detetar…",
			"settings.cliDetectNotFound": "Nenhum programa audio.cpp foi encontrado automaticamente. Introduza o caminho completo ou escolha o programa.",
			"settings.cliDetectFailed": "Não foi possível procurar o programa audio.cpp. Tente novamente.",
			"settings.cliDetectHelp": "Não sabe onde está o programa? Escolha Detetar automaticamente para procurar nas localizações habituais neste computador.",
			"settings.pastePath": "Colar caminho",
			"settings.pasteFailed": "Não foi possível ler a área de transferência. Clique no campo e pressione Ctrl+V (⌘V no macOS).",
			"settings.browseFolder": "Escolher pasta…",
			"settings.browseCliFailed": "Não foi possível abrir o seletor de pastas. Tente novamente.",
			"filePicker.title": "Escolher o programa audio.cpp",
			"filePicker.pathLabel": "Pasta atual",
			"filePicker.up": "Pasta superior",
			"filePicker.drive": "Unidade",
			"filePicker.loading": "Carregando pasta…",
			"filePicker.empty": "Nenhuma subpasta ou programa nesta pasta.",
			"filePicker.truncated": "Esta pasta tem muitos itens para mostrar todos. Escolha uma pasta mais específica.",
			"filePicker.loadError": "Não foi possível abrir esta pasta. Tente novamente ou escolha outra.",
			"filePicker.choose": "Escolher este programa",
			"settings.modelsRootLabel": "Pasta de modelos",
			"settings.modelsRootPlaceholder": "Pasta de modelos da instalação do audio.cpp",
			"settings.modelsRootHelp": "Onde os modelos de fala baixados são armazenados. Deixe em branco para usar a pasta models ao lado do programa.",
			"settings.modelLabel": "Modelo de fala",
			"settings.modelAuto": "Automático",
			"settings.modelHelp": "O modelo que converte fala em texto. Automático escolhe um modelo instalado recomendado.",
			"settings.modelAutoCurrent": "Usando {model} no momento.",
			"settings.modelExplicitMissing": "O modelo selecionado não está instalado nesta pasta de modelos. Escolha outro ou baixe-o abaixo.",
			"settings.modelNone": "Nenhum modelo de fala compatível está instalado ainda. Baixe um abaixo.",
			"settings.languageLabel": "Idioma",
			"settings.languageAuto": "Automático",
			"settings.languageHelp": "O idioma falado. Automático deixa o modelo detectá-lo; escolher um idioma pode melhorar a precisão.",
			"settings.languageAutomaticOnly": "Este modelo detecta automaticamente o idioma falado.",
			"settings.backendLabel": "Backend de processamento",
			"settings.backendAuto": "Automático",
			"settings.backendAutoCurrent": "Usando {backend} no momento.",
			"settings.backendHelp": "Onde o modelo é executado. Automático prefere o dispositivo disponível mais rápido.",
			"settings.advanced": "Avançado",
			"settings.dictationModeLabel": "Como funciona o atalho de ditado",
			"settings.dictationModeToggle": "Premir uma vez para começar, outra vez para parar",
			"settings.dictationModePushToTalk": "Manter para falar, soltar para transcrever",
			"settings.dictationModeHelp": "Com manter para falar, mantenha o atalho de ditado premido enquanto fala e solte a tecla principal para transcrever. Se uma libertação não for detetada, por exemplo quando a janela perdeu o foco, use o botão de parar — ou a duração máxima de gravação, que continua a aplicar-se.",
			"settings.silenceStopLabel": "Parar a gravação no silêncio",
			"settings.silenceStopOff": "Desligado (parar manualmente)",
			"settings.silenceStop1Second": "Após 1 segundo de silêncio",
			"settings.silenceStop2Seconds": "Após 2 segundos de silêncio",
			"settings.silenceStop3Seconds": "Após 3 segundos de silêncio",
			"settings.silenceStop5Seconds": "Após 5 segundos de silêncio",
			"settings.silenceStopHelp": "Desligado por padrão: a gravação continua até você pará-la (ou atingir a duração máxima). Quando ativado, cada trecho falado é transcrito e inserido a cada pausa, e a gravação para sozinha após um segundo silêncio sem fala entre eles. Aplica-se ao botão do microfone e ao ditado alternado; no modo pressionar para falar, continua parando ao soltar a tecla. Pausas dentro de uma frase são seguras até o tempo escolhido.",
			"settings.silenceStopPushToTalkHelp": "Disponível apenas no modo alternado: com manter para falar, o ditado para quando você solta o atalho, então a parada por silêncio não se aplica. Sua escolha é mantida e voltará a valer se você voltar ao modo alternado.",
			"settings.silenceStopHelpVadReady": "Um modelo de deteção de fala está instalado: o silêncio antes e depois das suas palavras também é cortado antes da transcrição, para os ditados começarem um pouco mais rápido. Se a deteção falhar alguma vez, a gravação é transcrita sem corte.",
			"settings.silenceStopHelpVadMissing": "A paragem automática funciona sem ele, mas cortar o silêncio à volta das suas palavras precisa de um pequeno modelo de deteção de fala. Baixe-o uma vez e os ditados ficam um pouco mais rápidos; sem ele, as gravações são transcritas tal como faladas.",
			"settings.silenceStopHelpVadUnavailable": "A sua versão do audio.cpp não oferece nenhum modelo de deteção de fala no catálogo, por isso as gravações são transcritas tal como faladas. A paragem automática continua a funcionar. Uma versão mais recente do audio.cpp adiciona um.",
			"settings.silenceStopVadDownloadButton": "Baixar modelo de deteção de fala",
			"settings.silenceStopVadReady": "{model} está pronto. O silêncio à volta das suas palavras será cortado antes da transcrição.",
			"settings.diagnosticSilenceStop": "Parar no silêncio: {value}",
			"settings.diagnosticVadModel": "Modelo de deteção de fala: {value}",
			"settings.autoReadAfterInsertLabel": "Ler a transcrição depois de a inserir",
			"settings.autoReadAfterInsertHelp": "Desativado por predefinição. Quando está ativado, o texto que acabou de ser inserido é lido em voz alta assim que o ditado termina — sem mais cliques e apenas o texto inserido, nunca o rascunho inteiro. Cada leitura recarrega a voz de leitura, por isso espera alguns segundos até começar. Iniciar um novo ditado ou ouvir noutro lugar para a leitura. Sem uma voz de leitura instalada, ou se a leitura falhar, o ditado termina exatamente como habitualmente.",
			"settings.autoReadAfterInsertHelpNoVoice": "Ainda não há uma voz de leitura instalada: nada será lido em voz alta até você baixar uma em “Obter uma voz de leitura” abaixo.",
			"settings.autoReadAssistantRepliesLabel": "Ler automaticamente as respostas do assistente",
			"settings.autoReadAssistantRepliesHelp": "Desativado por predefinição. Quando está ativado, cada resposta do assistente é lida em voz alta assim que termina — sem mais cliques e apenas o texto final da resposta, nunca o raciocínio ou as chamadas de ferramentas acima. As respostas que já estão na conversa nunca são lidas, nem as respostas antigas às quais você volta ao rolar para trás: apenas uma resposta que termina enquanto esta página está aberta é lida. O âmbito de leitura acima precisa incluir as respostas do assistente. Nada é lido enquanto você dita ou enquanto outra leitura toca, e começar um novo ditado interrompe a leitura. Sem uma voz de leitura instalada, ou se uma resposta for longa demais para ser lida, nada é lido e a conversa continua como habitual. Cada leitura recarrega a voz de leitura, por isso espera alguns segundos até começar.",
			"settings.autoReadAssistantRepliesHelpNoVoice": "Ainda não há uma voz de leitura instalada: nada será lido em voz alta até você baixar uma em “Obter uma voz de leitura” abaixo.",
			"settings.readingScopeLabel": "Âmbito da leitura em voz alta",
			"settings.readingScopeHelp": "Os botões Ouvir do compositor e a leitura automática após a inserção contam como rascunho; os botões Ouvir das respostas do assistente contam como respostas.",
			"settings.readingScopeBoth": "Ambos",
			"settings.readingScopeDraft": "Apenas o rascunho do chat",
			"settings.readingScopeAssistant": "Apenas respostas do assistente",
			"settings.diagnosticAutoReadAfterInsert": "Leitura da transcrição após a inserção: {value}",
			"settings.diagnosticAutoReadAssistantReplies": "Ler automaticamente as respostas do assistente: {value}",
			"settings.diagnosticReadingScope": "Âmbito da leitura em voz alta: {value}",
			"settings.maxDurationLabel": "Duração máxima da gravação",
			"settings.maxDurationHelp": "Quanto tempo um ditado pode durar. A gravação para limpo nesse limite e transcreve o que foi gravado. Ditados mais longos demoram proporcionalmente mais para transcrever, e alguns modelos são menos precisos em gravações muito longas.",
			"settings.maxDuration2Minutes": "2 minutos",
			"settings.maxDuration5Minutes": "5 minutos",
			"settings.maxDuration10Minutes": "10 minutos",
			"settings.persistentServerLabel": "Usar o servidor persistente do audio.cpp",
			"settings.persistentServerOn": "Ativado",
			"settings.persistentServerOff": "Desativado",
			"settings.persistentServerHelp": "Mantém o modelo de voz carregado entre ditados, para que o próximo comece quase imediatamente. Também ocupa mais memória enquanto o DeepSeek Harness está aberto. Se algo der errado, o ditado volta automaticamente ao método padrão.",
			"settings.persistentServerReady": "O modelo de voz está pronto. Seu próximo ditado começará quase imediatamente.",
			"settings.persistentServerFailed": "O modelo de voz não pode ser mantido pronto no momento. O ditado usa o método padrão.",
			"settings.idleUnloadLabel": "Descarregar o modelo de voz quando ocioso",
			"settings.idleUnloadNever": "Nunca (mantê-lo carregado)",
			"settings.idleUnload1Minute": "Após 1 minuto",
			"settings.idleUnload5Minutes": "Após 5 minutos",
			"settings.idleUnload10Minutes": "Após 10 minutos",
			"settings.idleUnload30Minutes": "Após 30 minutos",
			"settings.idleUnloadHelp": "Libera a memória ocupada pelo modelo de voz após esse tempo sem ditado, mantendo o modo pronto ativo. O próximo ditado demora um pouco mais enquanto o modelo é carregado novamente.",
			"settings.idleUnloadHelpOff": "Funciona apenas quando o servidor persistente acima está ativado.",
			"settings.pythonLabel": "Python para downloads",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "Programa Python 3 opcional usado apenas para baixar modelos.",
			"settings.managerLabel": "Gerenciador de modelos",
			"settings.managerPlaceholder": "audiocpp_model_manager ou tools/model_manager_v2.py ao lado do programa",
			"settings.managerHelp": "Caminho opcional para o gerenciador de modelos do audio.cpp, o programa audiocpp_model_manager ou o script model_manager_v2.py. Deixe em branco para usar a cópia ao lado do programa.",
			"settings.save": "Salvar configurações",
			"settings.saving": "Salvando…",
			"settings.saved": "Configurações salvas.",
			"settings.saveFailed": "Não foi possível salvar as configurações. Tente novamente.",
			"settings.downloadBusySave": "Um modelo está sendo baixado. Suas alterações serão salvas quando o download terminar.",
			"settings.readOnly": "As configurações são somente leitura neste perfil.",
			"settings.cliFound": "audio.cpp {version} encontrado.",
			"settings.cliMissing": "Nenhum programa audio.cpp foi encontrado neste caminho.",
			"settings.cliNotConfigured": "Informe o caminho do programa audio.cpp.",
			"settings.cliError": "Não foi possível iniciar o programa audio.cpp. Verifique o caminho e tente novamente.",
			"settings.catalogMissing": "O catálogo de modelos do audio.cpp não foi encontrado. Verifique se model_specs está ao lado do programa ou acima da pasta de modelos.",
			"settings.backendUnavailable": "O backend de processamento escolhido não está disponível neste computador.",
			"settings.downloadHeading": "Obter um modelo de fala",
			"settings.downloadIntro": "Baixe um modelo de reconhecimento de fala do catálogo do audio.cpp. Os modelos são salvos na pasta de modelos acima.",
			"settings.downloadLabel": "Modelo para baixar",
			"settings.downloadButton": "Baixar modelo",
			"settings.downloading": "Baixando {model}…",
			"settings.downloadingUnknown": "Baixando modelo…",
			"settings.downloadCancel": "Cancelar download",
			"settings.downloadDone": "{model} está pronto e selecionado.",
			"settings.downloadFailed": "O download do modelo falhou. Verifique sua conexão e tente novamente.",
			"settings.downloadAlreadyRunning": "Um modelo já está sendo baixado.",
			"settings.downloadCancelled": "Download cancelado.",
			"settings.downloadNone": "Nenhum outro modelo compatível está listado nesta instalação do audio.cpp.",
			"settings.downloadUnavailableManager": "Downloads pelo aplicativo precisam do gerenciador de modelos do audio.cpp. Installe a versão completa do audio.cpp ou informe o local dele em Avançado.",
			"settings.downloadUnavailablePython": "Downloads pelo aplicativo precisam do gerenciador nativo ou do Python 3. Installe um dos dois ou informe o local do Python em Avançado.",
			"settings.downloadPythonLink": "Baixar Python em python.org",
			"settings.guidedInstallPython": "Instalar o Python com uma sessão guiada",
			"settings.guidedInstallAudioCpp": "Instalar o audio.cpp com uma sessão guiada",
			"settings.guidedSessionOpened": "Uma nova sessão foi aberta com as instruções de instalação na caixa de mensagem, prontas para enviar. Revise-as e envie — nada é executado até você enviar.",
			"settings.guidedPromptCopied": "Não foi possível abrir uma sessão a partir daqui. As instruções de instalação foram copiadas — cole-as em uma nova conversa para começar.",
			"settings.guidedPromptReady": "Não foi possível abrir uma sessão a partir daqui. Copie as instruções abaixo para uma nova conversa para começar.",
			"settings.downloadUnavailableCatalog": "Downloads precisam do catálogo de modelos do audio.cpp. Verifique se a pasta model_specs está presente ao lado do programa.",
			"settings.installedHeading": "Modelos de voz instalados",
			"settings.installedIntro": "Modelos de voz que já estão neste computador. Remover um deles elimina os seus ficheiros e liberta o espaço que ocupa.",
			"settings.modelSizeOnDisk": "{size} neste computador",
			"settings.removeModel": "Remover",
			"settings.removeConfirm": "Remover {model}? Os seus ficheiros serão eliminados deste computador, libertando {size}.",
			"settings.removeConfirmNoSize": "Remover {model}? Os seus ficheiros serão eliminados deste computador.",
			"settings.removeConfirmButton": "Remover modelo",
			"settings.modelInUse": "Modelo ativo. Para o remover, escolha primeiro Automático (ou outro modelo) acima.",
			"settings.modelRemoved": "{model} removido.",
			"settings.modelRemovedFreed": "{model} removido, libertando {size}.",
			"settings.modelRemoveFailed": "Não foi possível remover {model}. Tente novamente.",
			"settings.modelActiveCannotRemove": "Esse modelo está selecionado atualmente. Escolha Automático acima e depois remova-o.",
			"settings.downloadNeedsSize": "Este modelo precisa de cerca de {size} de espaço.",
			"settings.downloadSpaceFree": "Há {free} livres onde os modelos são armazenados.",
			"settings.downloadInsufficientSpace": "Espaço insuficiente: este modelo precisa de cerca de {size}, mas apenas {free} está livre onde os modelos são armazenados. Remova outro modelo ou liberte espaço e tente novamente.",
			"settings.downloadInsufficientSpaceShort": "Espaço insuficiente onde os modelos são armazenados. Remova outro modelo ou liberte espaço e tente novamente.",
			"settings.loading": "Verificando a configuração de voz…",
			"settings.loadError": "Não foi possível carregar as configurações de voz.",
			"settings.retry": "Tentar novamente",
			"settings.ready": "Pronto para ditar no campo de mensagem do chat.",
			"settings.notReady": "Conclua a configuração abaixo para ativar o ditado.",
			"settings.diagnosticCopy": "Copiar diagnóstico",
			"settings.diagnosticHeading": "Diagnóstico do Voice CLI",
			"settings.diagnosticHint": "Para um relatório de erro. Ao clicar, um bloco de texto é copiado e mostrado abaixo — a prévia é exatamente o que foi copiado; verifique-a antes de colar. Ele é montado a partir das configurações salvas desta página e contém a versão do plugin e o estado da configuração: programa audio.cpp e backends de processamento, catálogo de modelos, modelos, pasta de modelos, gerenciador de modelos e Python, e o problema de configuração atual. Nada mais — sem transcrições nem áudio. Os caminhos estão incluídos (podem mostrar seu nome de usuário); remova do texto colado o que você não quer compartilhar.",
			"settings.diagnosticCopied": "Diagnóstico copiado. Verifique a prévia, se quiser, e cole-o no seu relatório de erro.",
			"settings.diagnosticCopyFailed": "Não foi possível copiar automaticamente. Selecione o texto do diagnóstico abaixo e copie você mesmo.",
			"settings.diagnosticNone": "nenhum",
			"settings.diagnosticPlugin": "Versão do plugin: {version}",
			"settings.diagnosticCliPath": "Caminho do programa audio.cpp: {value}",
			"settings.diagnosticCliDetected": "Programa audio.cpp detectado, mas não salvo: {path} (versão {version})",
			"settings.diagnosticBackends": "Backends de processamento disponíveis: {value}",
			"settings.diagnosticActiveBackend": "Backend de processamento ativo: {value}",
			"settings.diagnosticCatalog": "Catálogo de modelos: {value}",
			"settings.diagnosticFound": "encontrado",
			"settings.diagnosticNotFound": "não encontrado",
			"settings.diagnosticModels": "Modelos instalados: {installed}; modelos para download oferecidos: {downloadable}",
			"settings.diagnosticModel": "Modelo em uso: {value}",
			"settings.diagnosticModelAuto": "Modelo em uso: {model} (escolhido automaticamente)",
			"settings.diagnosticModelNamed": "Modelo em uso: {model}",
			"settings.diagnosticModelsFolder": "Pasta de modelos: {value}",
			"settings.diagnosticServer": "Servidor persistente do audio.cpp: {value}",
			"settings.diagnosticServerOff": "desativado (o audiocpp_cli é iniciado em cada ditado)",
			"settings.diagnosticServerReady": "ativado, carregado e pronto",
			"settings.diagnosticServerStopped": "ativado, ainda não iniciado (inicia no próximo ditado)",
			"settings.diagnosticServerStarting": "ativado, iniciando agora",
			"settings.diagnosticServerFailed": "ativado, mas indisponível no momento (usando o ditado padrão)",
			"settings.diagnosticManagerReady": "Gerenciador de modelos: pronto",
			"settings.diagnosticManagerNativeReady": "Gerenciador de modelos: pronto (programa nativo em {path})",
			"settings.diagnosticManagerPythonReady": "Gerenciador de modelos: pronto (script Python em {path}; Python: {python}, versão {version})",
			"settings.diagnosticManagerNativeMissing": "Gerenciador de modelos: programa nativo não encontrado em {path}",
			"settings.diagnosticManagerScriptMissing": "Gerenciador de modelos: script Python não encontrado em {path}",
			"settings.diagnosticManagerPythonMissing": "Gerenciador de modelos: script Python em {path}, mas nenhum interpretador Python 3 foi encontrado",
			"settings.diagnosticManagerNoCatalog": "Gerenciador de modelos: indisponível até o catálogo de modelos ser encontrado",
			"settings.diagnosticManagerUnavailable": "Gerenciador de modelos: indisponível",
			"settings.diagnosticSetupIssue": "Problema de configuração: {value}",
			"settings.diagnosticIssueNone": "nenhum (pronto para ditar)",
			"settings.diagnosticBannerHint": "Copiar um diagnóstico para um relatório de erro",
			"settings.diagnosticUnsaved": "As alterações ainda não salvas não estão incluídas.",
			"settings.diagnosticStale": "As configurações mudaram desde que este diagnóstico foi copiado. Copie-o novamente para um relatório atualizado.",
			"settings.diagnosticIssueModelNone": "Nenhum modelo de fala compatível está instalado.",
			"settings.diagnosticIssueModelMissing": "O modelo de fala selecionado não está instalado na pasta de modelos.",
			"settings.diagnosticModelsFolderDefault": "Pasta de modelos: {value} (pasta padrão ao lado do programa)",
			"settings.languageCountOne": "{count} idioma",
			"settings.languageCountMany": "{count} idiomas",
			"shortcut.dictate": "Voice CLI: iniciar ou parar o ditado",
			"shortcut.undo": "Voice CLI: desfazer a última transcrição"
		};
		//#endregion
		//#region src/client/translations/ru.ts
		const ru = {
			dictate: "Диктовка с Voice CLI",
			starting: "Подготовка микрофона…",
			recording: "Запись…",
			recordingLeft: "осталось {time}",
			pushToTalkHint: "Отпустите клавишу сочетания, когда закончите говорить.",
			transcribing: "Расшифровка…",
			cancel: "Отмена",
			stop: "Остановить и расшифровать",
			discard: "Удалить запись",
			retry: "Повторить",
			insert: "Вставить",
			openSettings: "Открыть настройки",
			dismiss: "Закрыть",
			undoLast: "Отменить последнюю расшифровку",
			undoDone: "Последняя расшифровка отменена.",
			undoFailed: "Не удалось отменить последнюю расшифровку.",
			undoUnavailable: "Нет расшифровки для отмены.",
			history: "История транскрипций",
			historyEmpty: "Пока нет ни одной транскрипции. Когда вы закончите диктовку, её текст сохранится здесь — только на этом устройстве.",
			historyLocal: "Хранится только в этом браузере, на этом устройстве. Ничего отсюда никуда не отправляется.",
			historyClear: "Очистить историю",
			historyClearConfirm: "Удалить всё",
			historyCleared: "История очищена.",
			historyCopied: "Скопировано",
			historyCopy: "Скопировать транскрипцию",
			historyClose: "Закрыть историю",
			quickOptions: "Голосовые параметры",
			quickOpenFullSettings: "Открыть полные настройки",
			quickSaveFailed: "Не удалось сохранить это изменение. Ваш прежний выбор остаётся в силе.",
			quickModelNone: "Голосовая модель ещё не установлена. Откройте полные настройки ниже, чтобы скачать её.",
			quickModelMissing: "Выбранная голосовая модель не установлена. Выберите другую выше или скачайте её в полных настройках ниже.",
			quickReadingVoiceNone: "Голос для чтения ещё не установлен. Откройте полные настройки ниже, чтобы скачать его.",
			quickReadingVoiceMissing: "Выбранный голос для чтения не установлен. Выберите другой выше или скачайте его в полных настройках ниже.",
			"install.title": "Перед началом работы установите audio.cpp",
			"install.body": "Voice CLI использует audio.cpp для локального распознавания речи. audio.cpp и речевые модели не входят в комплект: скачайте последнюю официальную версию, полностью распакуйте архив и сохраните его папки рядом с программой.",
			"install.windows": "Скачать для Windows",
			"install.macos": "Скачать для macOS",
			"install.linux": "Скачать для Linux",
			"install.pickHeading": "Какой файл скачать? Многоточие означает номер версии.",
			"install.exampleWindows": "Windows x64, простейший вариант (CPU)",
			"install.exampleWindowsCuda": "Windows x64 с видеокартой NVIDIA",
			"install.exampleMacApple": "macOS, Apple silicon",
			"install.exampleMacIntel": "macOS, Intel",
			"install.exampleLinux": "Linux x64, простейший вариант (CPU)",
			"install.hint": "Скачайте файл, в имени которого есть bin, как в примерах выше. Файлы с lib — это библиотеки для разработчиков, а не программа. Для CUDA скачайте архивы bin и соответствующий cudart и распакуйте оба в одну папку. Распакуйте весь архив и сохраните его папки рядом с программой.",
			"credits.poweredBy": "Работает на",
			"credits.createdBy": "автор",
			"credits.starPlugin": "Поставить звезду Voice CLI на GitHub",
			setupChecking: "Проверка настроек голоса…",
			setupNeeded: "Для голосовой диктовки нужна быстрая настройка. Выберите программу audio.cpp и установленную речевую модель в настройках плагина.",
			setupManual: "Откройте страницу «Плагины» и выберите Voice CLI, чтобы завершить настройку.",
			busy: "Другая диктовка уже выполняется.",
			empty: "Речь не распознана. Попробуйте ещё раз.",
			tooShort: "Слишком коротко. Говорите немного дольше, затем остановите запись.",
			tooLong: "Запись слишком длинная. Ограничьте диктовку {minutes} мин.",
			timeout: "Расшифровка заняла слишком много времени и была остановлена. Попробуйте более короткую диктовку или более быструю модель либо backend в настройках.",
			failed: "Не удалось расшифровать запись. Проверьте настройки голоса и попробуйте ещё раз.",
			failedLong: "Не удалось расшифровать запись. Некоторые речевые модели не справляются с такими длинными записями; попробуйте более короткую диктовку или другую модель в настройках.",
			modelMissing: "Выбранная речевая модель больше недоступна. Выберите её снова в настройках.",
			backendMissing: "Выбранный вычислительный backend недоступен. Выберите другой в настройках.",
			permission: "Доступ к микрофону заблокирован. Разрешите DeepSeek Harness доступ к микрофону в браузере или системных настройках и попробуйте ещё раз.",
			noDevice: "Микрофон не найден. Подключите микрофон и попробуйте ещё раз.",
			insecure: "Для микрофона нужна защищённая страница. Откройте DeepSeek Harness через localhost или HTTPS и попробуйте ещё раз.",
			captureFailed: "Не удалось записать аудио. Попробуйте ещё раз.",
			decodeFailed: "Не удалось обработать запись. Попробуйте ещё раз.",
			interrupted: "Микрофон неожиданно отключился. Попробуйте ещё раз.",
			conflict: "Черновик изменился во время записи. Вставьте расшифровку или удалите её.",
			noConnection: "Голосовая служба не ответила. Попробуйте ещё раз.",
			listen: "Прослушать черновик",
			listenMessage: "Прослушать это сообщение",
			speaking: "Подготовка голоса для чтения…",
			playing: "Читается вслух…",
			stopListening: "Остановить чтение",
			listenEmpty: "Сначала напишите что-нибудь, затем прослушайте это вслух.",
			listenNoModel: "Для чтения вслух нужна модель читающего голоса. Скачайте её в настройках плагина и прослушайте снова.",
			listenSetupNeeded: "Для чтения вслух сначала нужно настроить программу audio.cpp. Выберите её в настройках плагина.",
			listenNoText: "Не удалось найти текст этого сообщения для чтения.",
			listenFailed: "Чтение вслух не удалось. Проверьте читающий голос в настройках и повторите.",
			listenTooLong: "Этот текст слишком длинный для одного чтения. Сократите его и повторите.",
			listenTimeout: "Чтение вслух заняло слишком много времени и было остановлено. Попробуйте более короткий текст.",
			autoReadFailed: "Транскрипция вставлена, но прочитать её вслух не удалось.",
			"settings.readingVoiceLabel": "Читающий голос",
			"settings.readingVoiceAuto": "Автоматически",
			"settings.readingVoiceHelp": "Голос, который читает тексты вслух, — кнопка прослушивания черновика и действие прослушивания у сообщений ассистента. Чтение остаётся на этом компьютере; ничего не отправляется в облако. Автоматически выбирается рекомендованный установленный читающий голос. Каждое чтение запускает голосовую модель заново: перед началом пройдёт несколько секунд.",
			"settings.readingVoiceAutoCurrent": "Сейчас используется: {model}.",
			"settings.readingVoiceExplicitMissing": "Выбранный читающий голос не установлен в этой папке моделей. Выберите другой или скачайте его ниже.",
			"settings.readingVoiceNone": "Читающий голос ещё не установлен. Скачайте его ниже.",
			"settings.voiceLabel": "Голос",
			"settings.voiceAuto": "Голос модели по умолчанию",
			"settings.voiceHelp": "Встроенный голос выбранной модели чтения. Оставьте значение по умолчанию, если другой голос не нужен.",
			"settings.readingLanguageLabel": "Язык чтения",
			"settings.readingLanguageHelp": "Язык читаемого текста. Автоматически решение принимает выбранный голос; для некоторых голосов явно указанный язык должен совпадать с голосом.",
			"settings.ttsDownloadHeading": "Получить читающий голос",
			"settings.ttsDownloadIntro": "Скачайте читающий синтезированный голос из каталога audio.cpp. Как и речевая модель, он сохраняется в папке моделей выше и работает только на этом компьютере.",
			"settings.ttsDownloadLabel": "Читающий голос для скачивания",
			"settings.ttsDownloadButton": "Скачать читающий голос",
			"settings.ttsDownloadDone": "{model} готова и выбрана.",
			"settings.ttsDownloadNone": "Эта установка audio.cpp не предлагает другого читающего голоса.",
			"settings.ttsInstalledHeading": "Установленные читающие голоса",
			"settings.ttsInstalledIntro": "Читающие голоса, уже находящиеся на этом компьютере. Удаление удаляет их файлы и освобождает занимаемое место.",
			"settings.ttsModelInUse": "Активный читающий голос. Чтобы удалить его, сначала выберите «Автоматически» (или другой голос) в поле «Читающий голос» выше.",
			"settings.diagnosticTtsModels": "Читающие голоса: установлено {installed}; доступно для скачивания {downloadable}",
			"settings.diagnosticTtsModel": "Используемый читающий голос: {value}",
			"settings.diagnosticTtsModelAuto": "Используемый читающий голос: {model} (выбран автоматически)",
			"settings.diagnosticTtsModelNamed": "Используемый читающий голос: {model}",
			"settings.heading": "Голосовая диктовка",
			"settings.intro": "Превращайте сказанное в редактируемый текст черновика чата с помощью локальной модели audio.cpp. В облако ничего не отправляется.",
			"settings.shortcutHint": "Запускайте, останавливайте диктовку или отменяйте её с клавиатуры. Обе команды Voice CLI можно изменить в диалоге «Сочетания клавиш» DSH.",
			"settings.shortcutAction": "Открыть сочетания клавиш",
			"settings.shortcutUnavailable": "Не удалось открыть сочетания клавиш DSH здесь. Откройте их в настройках DSH.",
			"settings.cliLabel": "Программа audio.cpp",
			"settings.cliPlaceholder": "Полный путь к audiocpp_cli.exe",
			"settings.cliHelp": "Программа audio.cpp командной строки, установленная на этом компьютере (audiocpp_cli.exe в Windows, audiocpp_cli в macOS и Linux).",
			"settings.chooseProgram": "Выбрать программу…",
			"settings.cliDetect": "Определить автоматически",
			"settings.cliDetecting": "Определение…",
			"settings.cliDetectNotFound": "Программа audio.cpp не была найдена автоматически. Введите полный путь или выберите программу.",
			"settings.cliDetectFailed": "Не удалось найти программу audio.cpp. Попробуйте ещё раз.",
			"settings.cliDetectHelp": "Не знаете, где находится программа? Выберите «Определить автоматически», чтобы выполнить поиск в обычных местах на этом компьютере.",
			"settings.pastePath": "Вставить путь",
			"settings.pasteFailed": "Не удалось прочитать буфер обмена. Нажмите в поле и используйте Ctrl+V (⌘V на macOS).",
			"settings.browseFolder": "Выбрать папку…",
			"settings.browseCliFailed": "Не удалось открыть выбор папки. Попробуйте ещё раз.",
			"filePicker.title": "Выберите программу audio.cpp",
			"filePicker.pathLabel": "Текущая папка",
			"filePicker.up": "Родительская папка",
			"filePicker.drive": "Диск",
			"filePicker.loading": "Загрузка папки…",
			"filePicker.empty": "В этой папке нет подпапок или программ.",
			"filePicker.truncated": "В папке слишком много элементов. Выберите более конкретную папку.",
			"filePicker.loadError": "Не удалось открыть эту папку. Попробуйте ещё раз или выберите другую.",
			"filePicker.choose": "Выбрать эту программу",
			"settings.modelsRootLabel": "Папка моделей",
			"settings.modelsRootPlaceholder": "Папка моделей в установке audio.cpp",
			"settings.modelsRootHelp": "Где хранятся скачанные речевые модели. Оставьте пустым, чтобы использовать папку models рядом с программой.",
			"settings.modelLabel": "Речевая модель",
			"settings.modelAuto": "Автоматически",
			"settings.modelHelp": "Модель, которая превращает речь в текст. Автоматически выбирает рекомендованную установленную модель.",
			"settings.modelAutoCurrent": "Сейчас используется {model}.",
			"settings.modelExplicitMissing": "Выбранная модель не установлена в этой папке моделей. Выберите другую или скачайте ниже.",
			"settings.modelNone": "Совместимые речевые модели пока не установлены. Скачайте одну ниже.",
			"settings.languageLabel": "Язык",
			"settings.languageAuto": "Автоматически",
			"settings.languageHelp": "Язык речи. Автоматически позволяет модели определить его; выбор языка может повысить точность.",
			"settings.languageAutomaticOnly": "Эта модель определяет язык речи автоматически.",
			"settings.backendLabel": "Вычислительный backend",
			"settings.backendAuto": "Автоматически",
			"settings.backendAutoCurrent": "Сейчас используется {backend}.",
			"settings.backendHelp": "Где выполняется модель. Автоматически выбирает самое быстрое доступное устройство.",
			"settings.advanced": "Дополнительно",
			"settings.dictationModeLabel": "Как работает сочетание клавиш диктовки",
			"settings.dictationModeToggle": "Нажмите один раз, чтобы начать, ещё раз — чтобы остановить",
			"settings.dictationModePushToTalk": "Удерживайте, чтобы говорить, отпустите для расшифровки",
			"settings.dictationModeHelp": "В режиме удержания удерживайте сочетание клавиш диктовки, пока говорите, и отпустите его главную клавишу, чтобы расшифровать запись. Если отпускание не замечено, например когда окно потеряло фокус, нажмите кнопку остановки — либо сработает максимальная длительность записи, которая продолжает действовать.",
			"settings.silenceStopLabel": "Останавливать запись при тишине",
			"settings.silenceStopOff": "Выключено (остановка вручную)",
			"settings.silenceStop1Second": "После 1 секунды тишины",
			"settings.silenceStop2Seconds": "После 2 секунд тишины",
			"settings.silenceStop3Seconds": "После 3 секунд тишины",
			"settings.silenceStop5Seconds": "После 5 секунд тишины",
			"settings.silenceStopHelp": "По умолчанию выключено: запись идёт, пока вы её не остановите (или не достигнете максимальной длины). Когда включено, каждый произнесённый отрывок расшифровывается и вставляется при паузе, а запись останавливается сама после второй паузы без речи. Действует для кнопки микрофона и переключающей диктовки; в режиме «удерживай и говори» запись по-прежнему останавливается при отпускании клавиши. Паузы внутри фразы безопасны до выбранной длительности.",
			"settings.silenceStopPushToTalkHelp": "Доступно только в режиме переключения: при удержании для разговора диктовка останавливается при отпускании сочетания клавиш, поэтому остановка по тишине не применяется. Ваш выбор сохраняется и снова применится при возврате к режиму переключения.",
			"settings.silenceStopHelpVadReady": "Установлена модель определения речи: тишина перед словами и после них также обрезается перед расшифровкой, поэтому диктовки начинаются чуть быстрее. Если определение когда-нибудь не сработает, запись расшифруется без обрезки.",
			"settings.silenceStopHelpVadMissing": "Автоматическая остановка работает и без неё, но для обрезки тишины вокруг ваших слов нужна небольшая модель определения речи. Скачайте её один раз — диктовки станут чуть быстрее; без неё записи расшифровываются как есть.",
			"settings.silenceStopHelpVadUnavailable": "В вашей версии audio.cpp в каталоге нет модели определения речи, поэтому записи расшифровываются как есть. Автоматическая остановка при этом работает. Более новая версия audio.cpp добавляет такую модель.",
			"settings.silenceStopVadDownloadButton": "Скачать модель определения речи",
			"settings.silenceStopVadReady": "{model} готова. Тишина вокруг ваших слов будет обрезана перед расшифровкой.",
			"settings.diagnosticSilenceStop": "Остановка при тишине: {value}",
			"settings.diagnosticVadModel": "Модель определения речи: {value}",
			"settings.autoReadAfterInsertLabel": "Читать транскрипцию после вставки",
			"settings.autoReadAfterInsertHelp": "По умолчанию выключено. Когда включено, только что вставленный текст читается вслух сразу после окончания диктовки — без лишних щелчков и только вставленный текст, а не весь черновик. Каждое чтение заново загружает читающий голос, поэтому подождите несколько секунд. Начало новой диктовки или прослушивание в другом месте останавливает чтение. Если читающий голос не установлен или чтение не удалось, диктовка завершается точно как обычно.",
			"settings.autoReadAfterInsertHelpNoVoice": "Читающий голос ещё не установлен: вслух ничего не будет читаться, пока вы не скачаете один в разделе «Получить читающий голос» ниже.",
			"settings.autoReadAssistantRepliesLabel": "Автоматически читать ответы ассистента",
			"settings.autoReadAssistantRepliesHelp": "По умолчанию выключено. Когда включено, каждый ответ ассистента читается вслух сразу после завершения — без лишних щелчков и только финальный текст ответа, никогда рассуждения или вызовы инструментов выше. Ответы, уже находящиеся в разговоре, никогда не читаются, как и старые ответы, к которым вы возвращаетесь прокруткой назад: читается только ответ, завершившийся, пока эта страница открыта. Область чтения выше должна включать ответы ассистента. Во время диктовки или другого чтения ничего не произносится, а начало новой диктовки останавливает чтение. Если читающий голос не установлен или ответ слишком длинный для чтения, ничего не читается, и разговор продолжается как обычно. Каждое чтение заново загружает читающий голос, поэтому подождите несколько секунд.",
			"settings.autoReadAssistantRepliesHelpNoVoice": "Читающий голос ещё не установлен: вслух ничего не будет читаться, пока вы не скачаете один в разделе «Получить читающий голос» ниже.",
			"settings.readingScopeLabel": "Область чтения вслух",
			"settings.readingScopeHelp": "Кнопки прослушивания в редакторе и автоматическое чтение после вставки относятся к черновику; кнопки прослушивания ответов ассистента относятся к ответам.",
			"settings.readingScopeBoth": "И то, и другое",
			"settings.readingScopeDraft": "Только черновик чата",
			"settings.readingScopeAssistant": "Только ответы ассистента",
			"settings.diagnosticAutoReadAfterInsert": "Чтение транскрипции после вставки: {value}",
			"settings.diagnosticAutoReadAssistantReplies": "Автоматически читать ответы ассистента: {value}",
			"settings.diagnosticReadingScope": "Область чтения вслух: {value}",
			"settings.maxDurationLabel": "Максимальная длительность записи",
			"settings.maxDurationHelp": "Сколько может длиться одна диктовка. Запись аккуратно останавливается на этой границе, и записанное расшифровывается. Более длинные диктовки пропорционально дольше расшифровываются, а некоторые модели менее точны на очень длинных записях.",
			"settings.maxDuration2Minutes": "2 минуты",
			"settings.maxDuration5Minutes": "5 минут",
			"settings.maxDuration10Minutes": "10 минут",
			"settings.persistentServerLabel": "Использовать постоянный сервер audio.cpp",
			"settings.persistentServerOn": "Вкл.",
			"settings.persistentServerOff": "Выкл.",
			"settings.persistentServerHelp": "Держит речевую модель загруженной между диктовками, чтобы следующая начиналась почти сразу. Также занимает больше памяти, пока DeepSeek Harness открыт. Если что-то пойдёт не так, диктовка автоматически вернётся к обычному способу.",
			"settings.persistentServerReady": "Речевая модель готова. Следующая диктовка начнётся почти сразу.",
			"settings.persistentServerFailed": "Сейчас не удаётся держать речевую модель готовой. Диктовка использует обычный способ.",
			"settings.idleUnloadLabel": "Выгружать речевую модель при бездействии",
			"settings.idleUnloadNever": "Никогда (оставлять загруженной)",
			"settings.idleUnload1Minute": "Через 1 минуту",
			"settings.idleUnload5Minutes": "Через 5 минут",
			"settings.idleUnload10Minutes": "Через 10 минут",
			"settings.idleUnload30Minutes": "Через 30 минут",
			"settings.idleUnloadHelp": "Освобождает память, занятую речевой моделью, после этого времени без диктовки, при этом режим готовности остаётся включённым. Следующая диктовка займёт немного больше времени, пока модель загружается снова.",
			"settings.idleUnloadHelpOff": "Работает только когда включён постоянный сервер выше.",
			"settings.pythonLabel": "Python для загрузок",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "Необязательная программа Python 3, используемая только для загрузки моделей.",
			"settings.managerLabel": "Менеджер моделей",
			"settings.managerPlaceholder": "audiocpp_model_manager или tools/model_manager_v2.py рядом с программой",
			"settings.managerHelp": "Необязательный путь к менеджеру моделей audio.cpp — программе audiocpp_model_manager или скрипту model_manager_v2.py. Оставьте пустым, чтобы использовать копию рядом с программой.",
			"settings.save": "Сохранить настройки",
			"settings.saving": "Сохранение…",
			"settings.saved": "Настройки сохранены.",
			"settings.saveFailed": "Не удалось сохранить настройки. Попробуйте ещё раз.",
			"settings.downloadBusySave": "Модель загружается. Ваши изменения будут сохранены после завершения загрузки.",
			"settings.readOnly": "Настройки доступны только для чтения в этом профиле.",
			"settings.cliFound": "Найден audio.cpp {version}.",
			"settings.cliMissing": "По этому пути программа audio.cpp не найдена.",
			"settings.cliNotConfigured": "Укажите путь к программе audio.cpp.",
			"settings.cliError": "Не удалось запустить программу audio.cpp. Проверьте путь и попробуйте ещё раз.",
			"settings.catalogMissing": "Каталог моделей audio.cpp не найден. Проверьте, что model_specs находится рядом с программой или выше папки моделей.",
			"settings.backendUnavailable": "Выбранный вычислительный backend недоступен на этом компьютере.",
			"settings.downloadHeading": "Получить речевую модель",
			"settings.downloadIntro": "Скачайте модель распознавания речи из каталога audio.cpp. Модели сохраняются в папке моделей выше.",
			"settings.downloadLabel": "Модель для загрузки",
			"settings.downloadButton": "Скачать модель",
			"settings.downloading": "Загрузка {model}…",
			"settings.downloadingUnknown": "Загрузка модели…",
			"settings.downloadCancel": "Отменить загрузку",
			"settings.downloadDone": "{model} готова и выбрана.",
			"settings.downloadFailed": "Не удалось загрузить модель. Проверьте подключение и попробуйте ещё раз.",
			"settings.downloadAlreadyRunning": "Модель уже загружается.",
			"settings.downloadCancelled": "Загрузка отменена.",
			"settings.downloadNone": "В этой установке audio.cpp нет других совместимых моделей.",
			"settings.downloadUnavailableManager": "Для загрузки из приложения нужен менеджер моделей audio.cpp. Установите полную версию audio.cpp или укажите его расположение в разделе «Дополнительно».",
			"settings.downloadUnavailablePython": "Для загрузки из приложения нужен нативный менеджер моделей или Python 3. Установите один из них или укажите расположение Python в разделе «Дополнительно».",
			"settings.downloadPythonLink": "Скачать Python с python.org",
			"settings.guidedInstallPython": "Установить Python с пошаговой сессией",
			"settings.guidedInstallAudioCpp": "Установить audio.cpp с пошаговой сессией",
			"settings.guidedSessionOpened": "Открылась новая сессия с инструкциями по установке в поле сообщения, готовыми к отправке. Проверьте их и отправьте — ничего не запустится, пока вы не отправите.",
			"settings.guidedPromptCopied": "Не удалось открыть сессию отсюда. Инструкции по установке скопированы — вставьте их в новый чат, чтобы начать.",
			"settings.guidedPromptReady": "Не удалось открыть сессию отсюда. Скопируйте инструкции ниже в новый чат, чтобы начать.",
			"settings.downloadUnavailableCatalog": "Для загрузки нужен каталог моделей audio.cpp. Проверьте наличие папки model_specs рядом с программой.",
			"settings.installedHeading": "Установленные речевые модели",
			"settings.installedIntro": "Речевые модели, уже находящиеся на этом компьютере. Удаление модели стирает её файлы и освобождает занятое место.",
			"settings.modelSizeOnDisk": "{size} на этом компьютере",
			"settings.removeModel": "Удалить",
			"settings.removeConfirm": "Удалить {model}? Его файлы будут удалены с этого компьютера, и освободится {size}.",
			"settings.removeConfirmNoSize": "Удалить {model}? Его файлы будут удалены с этого компьютера.",
			"settings.removeConfirmButton": "Удалить модель",
			"settings.modelInUse": "Активная модель. Чтобы удалить её, сначала выберите выше «Автоматически» (или другую модель).",
			"settings.modelRemoved": "{model} удалён.",
			"settings.modelRemovedFreed": "{model} удалён, освобождено {size}.",
			"settings.modelRemoveFailed": "Не удалось удалить {model}. Попробуйте ещё раз.",
			"settings.modelActiveCannotRemove": "Эта модель сейчас выбрана. Выберите выше вариант «Автоматически», а затем удалите её.",
			"settings.downloadNeedsSize": "Для этой модели нужно около {size} места.",
			"settings.downloadSpaceFree": "В месте хранения моделей свободно {free}.",
			"settings.downloadInsufficientSpace": "Недостаточно места: этой модели нужно около {size}, но в месте хранения моделей свободно только {free}. Удалите другую модель или освободите место и попробуйте снова.",
			"settings.downloadInsufficientSpaceShort": "Недостаточно места в месте хранения моделей. Удалите другую модель или освободите место и попробуйте снова.",
			"settings.loading": "Проверка настроек голоса…",
			"settings.loadError": "Не удалось загрузить настройки голоса.",
			"settings.retry": "Повторить",
			"settings.ready": "Можно диктовать в поле ввода чата.",
			"settings.notReady": "Завершите настройку ниже, чтобы включить диктовку.",
			"settings.diagnosticCopy": "Копировать диагностику",
			"settings.diagnosticHeading": "Диагностика Voice CLI",
			"settings.diagnosticHint": "Для отчёта об ошибке. Нажатие кнопки копирует текстовый блок и показывает его ниже — предпросмотр в точности соответствует скопированному; проверьте его перед вставкой. Он собирается из сохранённых настроек на этой странице и содержит версию плагина и состояние настройки: программу audio.cpp и вычислительные backend, каталог моделей, модели, папку моделей, менеджер моделей и Python, а также текущую проблему настройки. Больше ничего — без транскрипций и аудио. Пути включены (они могут показать ваше имя пользователя); удалите из вставленного текста то, чем не хотите делиться.",
			"settings.diagnosticCopied": "Диагностика скопирована. При желании проверьте предпросмотр, затем вставьте её в отчёт об ошибке.",
			"settings.diagnosticCopyFailed": "Не удалось скопировать автоматически. Выделите текст диагностики ниже и скопируйте его вручную.",
			"settings.diagnosticNone": "не указан",
			"settings.diagnosticPlugin": "Версия плагина: {version}",
			"settings.diagnosticCliPath": "Путь к программе audio.cpp: {value}",
			"settings.diagnosticCliDetected": "Программа audio.cpp найдена, но не сохранена: {path} (версия {version})",
			"settings.diagnosticBackends": "Доступные вычислительные backend: {value}",
			"settings.diagnosticActiveBackend": "Активный вычислительный backend: {value}",
			"settings.diagnosticCatalog": "Каталог моделей: {value}",
			"settings.diagnosticFound": "найден",
			"settings.diagnosticNotFound": "не найден",
			"settings.diagnosticModels": "Установленные модели: {installed}; предлагаемые для загрузки модели: {downloadable}",
			"settings.diagnosticModel": "Используемая модель: {value}",
			"settings.diagnosticModelAuto": "Используемая модель: {model} (выбрана автоматически)",
			"settings.diagnosticModelNamed": "Используемая модель: {model}",
			"settings.diagnosticModelsFolder": "Папка моделей: {value}",
			"settings.diagnosticServer": "Постоянный сервер audio.cpp: {value}",
			"settings.diagnosticServerOff": "выключено (audiocpp_cli запускается при каждой диктовке)",
			"settings.diagnosticServerReady": "включено, модель загружена и готова",
			"settings.diagnosticServerStopped": "включено, ещё не запущен (запуск при следующей диктовке)",
			"settings.diagnosticServerStarting": "включено, запускается сейчас",
			"settings.diagnosticServerFailed": "включено, но сейчас недоступно (используется обычная диктовка)",
			"settings.diagnosticManagerReady": "Менеджер моделей: готов",
			"settings.diagnosticManagerNativeReady": "Менеджер моделей: готов (нативная программа: {path})",
			"settings.diagnosticManagerPythonReady": "Менеджер моделей: готов (скрипт Python: {path}; Python: {python}, версия {version})",
			"settings.diagnosticManagerNativeMissing": "Менеджер моделей: нативная программа не найдена по пути {path}",
			"settings.diagnosticManagerScriptMissing": "Менеджер моделей: скрипт Python не найден по пути {path}",
			"settings.diagnosticManagerPythonMissing": "Менеджер моделей: скрипт Python по пути {path}, но интерпретатор Python 3 не найден",
			"settings.diagnosticManagerNoCatalog": "Менеджер моделей: недоступен, пока не найден каталог моделей",
			"settings.diagnosticManagerUnavailable": "Менеджер моделей: недоступен",
			"settings.diagnosticSetupIssue": "Проблема настройки: {value}",
			"settings.diagnosticIssueNone": "нет (готов к диктовке)",
			"settings.diagnosticBannerHint": "Скопировать диагностику для отчёта об ошибке",
			"settings.diagnosticUnsaved": "Ещё не сохранённые изменения не включены.",
			"settings.diagnosticStale": "Настройки изменились с момента копирования этой диагностики. Скопируйте её снова для актуального отчёта.",
			"settings.diagnosticIssueModelNone": "Совместимая речевая модель не установлена.",
			"settings.diagnosticIssueModelMissing": "Выбранная речевая модель не установлена в папке моделей.",
			"settings.diagnosticModelsFolderDefault": "Папка моделей: {value} (папка по умолчанию рядом с программой)",
			"settings.languageCountOne": "{count} язык",
			"settings.languageCountMany": "Языков: {count}",
			"shortcut.dictate": "Voice CLI: начать или остановить диктовку",
			"shortcut.undo": "Voice CLI: отменить последнюю расшифровку"
		};
		//#endregion
		//#region src/client/translations/zh.ts
		const zh = {
			dictate: "使用 Voice CLI 听写",
			starting: "正在准备麦克风…",
			recording: "正在录音…",
			recordingLeft: "剩余 {time}",
			pushToTalkHint: "说完后松开快捷键。",
			transcribing: "正在转写…",
			cancel: "取消",
			stop: "停止并转写",
			discard: "丢弃录音",
			retry: "重试",
			insert: "插入",
			openSettings: "打开设置",
			dismiss: "关闭",
			undoLast: "撤销上一次转写",
			undoDone: "已撤销上一次转写。",
			undoFailed: "无法撤销上一次转写。",
			undoUnavailable: "没有可撤销的转写。",
			history: "转写记录",
			historyEmpty: "还没有转写记录。完成一次听写后，文本将保存在这里，仅保存在此设备上。",
			historyLocal: "仅存储在此浏览器中、此设备上。这里的内容不会发送到任何地方。",
			historyClear: "清空记录",
			historyClearConfirm: "全部删除",
			historyCleared: "记录已清空。",
			historyCopied: "已复制",
			historyCopy: "复制转写",
			historyClose: "关闭记录",
			quickOptions: "语音选项",
			quickOpenFullSettings: "打开完整设置",
			quickSaveFailed: "无法保存此更改。您之前的选择仍然有效。",
			quickModelNone: "尚未安装语音模型。请打开下方完整设置进行下载。",
			quickModelMissing: "所选语音模型未安装。请选择上方其他模型，或在下方完整设置中下载。",
			quickReadingVoiceNone: "尚未安装朗读语音。请打开下方完整设置进行下载。",
			quickReadingVoiceMissing: "所选朗读语音未安装。请选择上方其他语音，或在下方完整设置中下载。",
			"install.title": "听写前：请先安装 audio.cpp",
			"install.body": "Voice CLI 使用 audio.cpp 在本机进行语音识别。audio.cpp 和语音模型不随插件提供：请下载最新官方版本，解压完整压缩包，并将其中文件夹保留在程序旁边。",
			"install.windows": "下载 Windows 版",
			"install.macos": "下载 macOS 版",
			"install.linux": "下载 Linux 版",
			"install.pickHeading": "该下载哪个文件？省略号代表版本号。",
			"install.exampleWindows": "Windows x64（最简单，CPU）",
			"install.exampleWindowsCuda": "Windows x64 搭配 NVIDIA 显卡",
			"install.exampleMacApple": "macOS（Apple 芯片）",
			"install.exampleMacIntel": "macOS（Intel 芯片）",
			"install.exampleLinux": "Linux x64（最简单，CPU）",
			"install.hint": "请下载文件名中包含 bin 的文件（参考上方示例）。文件名包含 lib 的是给开发者的库，不是程序。使用 CUDA 时，请同时下载 bin 和对应的 cudart 压缩包，并解压到同一个文件夹。请解压整个压缩包，并将其中的文件夹保留在程序旁边。",
			"credits.poweredBy": "基于",
			"credits.createdBy": "作者",
			"credits.starPlugin": "在 GitHub 上为 Voice CLI 点星",
			setupChecking: "正在检查语音配置…",
			setupNeeded: "语音听写需要先完成简单配置。请在插件设置中选择 audio.cpp 程序和已安装的语音模型。",
			setupManual: "请打开“插件”页面并选择 Voice CLI 完成配置。",
			busy: "已有另一个听写任务正在进行。",
			empty: "未识别到语音，请重试。",
			tooShort: "录音太短。请多说一会儿再停止。",
			tooLong: "录音太长。每次听写请控制在 {minutes} 分钟以内。",
			timeout: "转写耗时过长，已停止。请尝试更短的听写，或在设置中换用更快的模型或后端。",
			failed: "转写失败。请检查语音设置后重试。",
			failedLong: "转写失败。某些语音模型无法处理这么长的录音；请尝试更短的听写或在设置中换用其他模型。",
			modelMissing: "所选语音模型已不可用。请在设置中重新选择。",
			backendMissing: "所选计算后端不可用。请在设置中选择其他后端。",
			permission: "麦克风访问被阻止。请在浏览器或系统设置中允许 DeepSeek Harness 使用麦克风，然后重试。",
			noDevice: "未找到麦克风。请连接麦克风后重试。",
			insecure: "麦克风需要安全页面。请通过 localhost 或 HTTPS 打开 DeepSeek Harness，然后重试。",
			captureFailed: "无法录制音频，请重试。",
			decodeFailed: "无法处理录音，请重试。",
			interrupted: "麦克风意外停止，请重试。",
			conflict: "说话期间草稿已发生变化。请插入转写内容或将其丢弃。",
			noConnection: "语音服务没有响应。请重试。",
			listen: "朗读草稿",
			listenMessage: "朗读这条消息",
			speaking: "正在准备朗读音色…",
			playing: "正在朗读…",
			stopListening: "停止朗读",
			listenEmpty: "先写点内容，然后聆听朗读。",
			listenNoModel: "朗读需要一个朗读模型。请在插件设置中下载一个，然后再次聆听。",
			listenSetupNeeded: "朗读需要先设置 audio.cpp 程序。请在插件设置中选择它。",
			listenNoText: "找不到这条消息的文本。",
			listenFailed: "朗读失败。请检查设置中的朗读音色，然后重试。",
			listenTooLong: "这段文本太长，无法一次性朗读。请缩短后重试。",
			listenTimeout: "朗读超时并已停止。请尝试较短的文本。",
			autoReadFailed: "转写已插入，但朗读失败。",
			"settings.readingVoiceLabel": "朗读音色",
			"settings.readingVoiceAuto": "自动",
			"settings.readingVoiceHelp": "朗读文本的声音——草稿的朗读按钮和助手消息上的聆听操作。朗读仅在本机进行；不会发送到云端。自动会选择推荐的已安装朗读音色。每次朗读都会重新启动语音模型，请稍等几秒。",
			"settings.readingVoiceAutoCurrent": "当前使用：{model}。",
			"settings.readingVoiceExplicitMissing": "所选朗读音色未安装在此模型文件夹中。请选择其他，或在下方下载。",
			"settings.readingVoiceNone": "尚未安装朗读音色。请在下方下载一个。",
			"settings.voiceLabel": "音色",
			"settings.voiceAuto": "模型默认",
			"settings.voiceHelp": "所选朗读模型的内置音色。如不想更改，请保留模型默认。",
			"settings.readingLanguageLabel": "朗读语言",
			"settings.readingLanguageHelp": "被朗读文本的语言。自动由所选音色决定；某些音色需要显式语言与音色匹配。",
			"settings.ttsDownloadHeading": "获取朗读音色",
			"settings.ttsDownloadIntro": "从 audio.cpp 目录下载文本转语音朗读音色。与语音模型一样，它保存在上方的模型文件夹中，只在本机运行。",
			"settings.ttsDownloadLabel": "要下载的朗读音色",
			"settings.ttsDownloadButton": "下载朗读音色",
			"settings.ttsDownloadDone": "{model} 已就绪并已选中。",
			"settings.ttsDownloadNone": "此 audio.cpp 安装未列出其他朗读音色。",
			"settings.ttsInstalledHeading": "已安装的朗读音色",
			"settings.ttsInstalledIntro": "本机上已有的朗读音色。移除会删除其文件并释放空间。",
			"settings.ttsModelInUse": "当前朗读音色。要移除它，请先在上方“朗读音色”中选择“自动”（或其他音色）。",
			"settings.diagnosticTtsModels": "朗读音色：已安装 {installed}；可下载 {downloadable}",
			"settings.diagnosticTtsModel": "正在使用的朗读音色：{value}",
			"settings.diagnosticTtsModelAuto": "正在使用的朗读音色：{model}（自动选择）",
			"settings.diagnosticTtsModelNamed": "正在使用的朗读音色：{model}",
			"settings.heading": "语音听写",
			"settings.intro": "使用本地 audio.cpp 模型，将你所说的话转成聊天草稿中可编辑的文字。内容不会发送到云端。",
			"settings.shortcutHint": "用键盘开始、停止或撤销听写。Voice CLI 的两个命令都可以在 DSH 的“快捷键”对话框中修改。",
			"settings.shortcutAction": "打开键盘快捷键",
			"settings.shortcutUnavailable": "无法在此打开 DSH 的键盘快捷键。请改为从 DSH 设置中打开。",
			"settings.cliLabel": "audio.cpp 程序",
			"settings.cliPlaceholder": "audiocpp_cli.exe 的完整路径",
			"settings.cliHelp": "安装在这台电脑上的 audio.cpp 命令行程序（Windows 为 audiocpp_cli.exe，macOS 和 Linux 为 audiocpp_cli）。",
			"settings.chooseProgram": "选择程序…",
			"settings.cliDetect": "自动检测",
			"settings.cliDetecting": "检测中…",
			"settings.cliDetectNotFound": "未自动找到 audio.cpp 程序。请输入完整路径或选择程序。",
			"settings.cliDetectFailed": "无法搜索 audio.cpp 程序。请重试。",
			"settings.cliDetectHelp": "不确定程序在哪里？请选择“自动检测”，在本地电脑的常用位置中搜索。",
			"settings.pastePath": "粘贴路径",
			"settings.pasteFailed": "无法读取剪贴板。请点击输入框，然后按 Ctrl+V（macOS 上为 ⌘V）。",
			"settings.browseFolder": "选择文件夹…",
			"settings.browseCliFailed": "无法打开文件夹选择器。请重试。",
			"filePicker.title": "选择 audio.cpp 程序",
			"filePicker.pathLabel": "当前文件夹",
			"filePicker.up": "上级文件夹",
			"filePicker.drive": "驱动器",
			"filePicker.loading": "正在加载文件夹…",
			"filePicker.empty": "此文件夹中没有子文件夹或程序。",
			"filePicker.truncated": "此文件夹中的项目过多，无法全部显示。请选择更具体的文件夹。",
			"filePicker.loadError": "无法打开此文件夹。请重试或选择其他文件夹。",
			"filePicker.choose": "选择此程序",
			"settings.modelsRootLabel": "模型文件夹",
			"settings.modelsRootPlaceholder": "audio.cpp 安装目录中的模型文件夹",
			"settings.modelsRootHelp": "下载的语音模型保存位置。留空则使用程序旁边的 models 文件夹。",
			"settings.modelLabel": "语音模型",
			"settings.modelAuto": "自动",
			"settings.modelHelp": "用于把语音转成文字的模型。自动会选择推荐的已安装模型。",
			"settings.modelAutoCurrent": "当前使用 {model}。",
			"settings.modelExplicitMissing": "所选模型未安装在此模型文件夹中。请选择其他模型或在下方下载。",
			"settings.modelNone": "尚未安装兼容的语音模型。请在下方下载。",
			"settings.languageLabel": "语言",
			"settings.languageAuto": "自动",
			"settings.languageHelp": "所说的语言。自动由模型判断；指定语言可能提高准确率。",
			"settings.languageAutomaticOnly": "此模型会自动检测所说的语言。",
			"settings.backendLabel": "计算后端",
			"settings.backendAuto": "自动",
			"settings.backendAutoCurrent": "当前使用 {backend}。",
			"settings.backendHelp": "模型运行的位置。自动会优先使用最快的可用设备。",
			"settings.advanced": "高级选项",
			"settings.dictationModeLabel": "听写快捷键的工作方式",
			"settings.dictationModeToggle": "按一次开始，再按一次停止",
			"settings.dictationModePushToTalk": "按住说话，松开转写",
			"settings.dictationModeHelp": "在「按住说话」模式下，说话时按住听写快捷键，松开其主键即可转写。如果没有检测到松开（例如窗口失去焦点），请使用停止按钮——或者仍然生效的最大录音时长。",
			"settings.silenceStopLabel": "静音时停止录音",
			"settings.silenceStopOff": "关闭（手动停止）",
			"settings.silenceStop1Second": "静音 1 秒后",
			"settings.silenceStop2Seconds": "静音 2 秒后",
			"settings.silenceStop3Seconds": "静音 3 秒后",
			"settings.silenceStop5Seconds": "静音 5 秒后",
			"settings.silenceStopHelp": "默认关闭：录音会持续到您手动停止（或达到最大时长）。开启后，每段语音都会在停顿处转录并插入，第二个无声间隔后录音会自动停止。适用于麦克风按钮和切换式听写；按住说话模式仍在松开按键时停止。句子中间的停顿在所选时长内都是安全的。",
			"settings.silenceStopPushToTalkHelp": "仅在切换模式下可用：按住说话时，松开快捷键即停止听写，因此静音停止不适用。您的选择会被保留，切换回切换模式后将再次生效。",
			"settings.silenceStopHelpVadReady": "已安装语音检测模型：转录前还会剪掉您话语前后的静音，听写开始稍快。若检测失败，录音将原样转录。",
			"settings.silenceStopHelpVadMissing": "没有它自动停止也能工作，但剪掉话语周围的静音需要一个小型语音检测模型。下载一次即可让听写稍快；没有它时录音按原样转录。",
			"settings.silenceStopHelpVadUnavailable": "您当前版本的 audio.cpp 目录中没有语音检测模型，因此录音将原样转录。自动停止仍可工作。较新的 audio.cpp 版本会添加此模型。",
			"settings.silenceStopVadDownloadButton": "下载语音检测模型",
			"settings.silenceStopVadReady": "{model} 已就绪。转录前会剪掉话语周围的静音。",
			"settings.diagnosticSilenceStop": "静音停止：{value}",
			"settings.diagnosticVadModel": "语音检测模型：{value}",
			"settings.autoReadAfterInsertLabel": "插入后朗读转写",
			"settings.autoReadAfterInsertHelp": "默认关闭。开启后，听写一结束，刚插入的文本就会被朗读——无需额外点击，且只读刚插入的文本，绝不读整个草稿。每次朗读都会重新加载朗读音色，所以开始前需要等几秒。开始新的听写或在其他地方收听都会停止朗读。如果没有安装朗读音色，或者朗读失败，听写仍会像平常一样完成。",
			"settings.autoReadAfterInsertHelpNoVoice": "尚未安装朗读音色：在下方“获取朗读音色”中下载一个之前，不会朗读任何内容。",
			"settings.autoReadAssistantRepliesLabel": "自动朗读助手的回复",
			"settings.autoReadAssistantRepliesHelp": "默认关闭。开启后，每条助手回复一结束就会被朗读——无需额外点击，且只读回复的最终文本，绝不读上方的思考或工具调用。已经在对话中的回复不会被读，向上滚动回看的旧回复也不会：只有在本页面打开期间结束的回复才会被读。上方的朗读范围需要包含助手回复。听写期间或另一段朗读播放期间不会朗读，开始新的听写会停止朗读。如果没有安装朗读音色，或者某条回复太长无法朗读，就什么都不读，对话照常继续。每次朗读都会重新加载朗读音色，所以开始前需要等几秒。",
			"settings.autoReadAssistantRepliesHelpNoVoice": "尚未安装朗读音色：在下方“获取朗读音色”中下载一个之前，不会朗读任何内容。",
			"settings.readingScopeLabel": "朗读范围",
			"settings.readingScopeHelp": "输入框中的“收听”按钮和插入后的自动朗读属于草稿；助手回复上的“收听”按钮属于回复。",
			"settings.readingScopeBoth": "两者",
			"settings.readingScopeDraft": "仅聊天草稿",
			"settings.readingScopeAssistant": "仅助手回复",
			"settings.diagnosticAutoReadAfterInsert": "插入后朗读转写：{value}",
			"settings.diagnosticAutoReadAssistantReplies": "自动朗读助手回复：{value}",
			"settings.diagnosticReadingScope": "朗读范围：{value}",
			"settings.maxDurationLabel": "最长录音时长",
			"settings.maxDurationHelp": "一次听写最长可录多久。达到此时长时录音会干净停止，并转写已录内容。听写越长，转写所需时间也越长；某些模型对很长的录音准确率会下降。",
			"settings.maxDuration2Minutes": "2 分钟",
			"settings.maxDuration5Minutes": "5 分钟",
			"settings.maxDuration10Minutes": "10 分钟",
			"settings.persistentServerLabel": "使用持久的 audio.cpp 服务器",
			"settings.persistentServerOn": "开",
			"settings.persistentServerOff": "关",
			"settings.persistentServerHelp": "在听写之间保持语音模型已加载，使下一次听写几乎立即开始。DeepSeek Harness 打开时也会占用更多内存。如果出现问题，听写会自动改用标准方式。",
			"settings.persistentServerReady": "语音模型已就绪。下一次听写几乎立即开始。",
			"settings.persistentServerFailed": "目前无法保持语音模型就绪。听写改用标准方式。",
			"settings.idleUnloadLabel": "空闲时卸载语音模型",
			"settings.idleUnloadNever": "不卸载（保持加载）",
			"settings.idleUnload1Minute": "1 分钟后",
			"settings.idleUnload5Minutes": "5 分钟后",
			"settings.idleUnload10Minutes": "10 分钟后",
			"settings.idleUnload30Minutes": "30 分钟后",
			"settings.idleUnloadHelp": "保持就绪模式开启的情况下，在无听写达到此时长后释放语音模型占用的内存。下一次听写需要重新加载模型，会稍慢一些。",
			"settings.idleUnloadHelpOff": "仅当上方的持久服务器开启时有效。",
			"settings.pythonLabel": "下载用 Python",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "可选的 Python 3 程序，仅用于下载模型。",
			"settings.managerLabel": "模型管理器",
			"settings.managerPlaceholder": "程序旁边的 audiocpp_model_manager 或 tools/model_manager_v2.py",
			"settings.managerHelp": "可选的 audio.cpp 模型管理器路径，可以是 audiocpp_model_manager 程序或 model_manager_v2.py 脚本。留空则使用程序旁边的副本。",
			"settings.save": "保存设置",
			"settings.saving": "正在保存…",
			"settings.saved": "设置已保存。",
			"settings.saveFailed": "无法保存设置，请重试。",
			"settings.downloadBusySave": "正在下载模型。下载完成后将保存您的更改。",
			"settings.readOnly": "此配置文件中的设置为只读。",
			"settings.cliFound": "已找到 audio.cpp {version}。",
			"settings.cliMissing": "此路径下未找到 audio.cpp 程序。",
			"settings.cliNotConfigured": "请输入 audio.cpp 程序的路径。",
			"settings.cliError": "无法启动 audio.cpp 程序。请检查路径后重试。",
			"settings.catalogMissing": "未找到 audio.cpp 模型目录。请检查 model_specs 是否在程序旁边或模型文件夹上一级。",
			"settings.backendUnavailable": "所选计算后端在此电脑上不可用。",
			"settings.downloadHeading": "获取语音模型",
			"settings.downloadIntro": "从 audio.cpp 目录下载语音识别模型。模型保存在上方的模型文件夹中。",
			"settings.downloadLabel": "要下载的模型",
			"settings.downloadButton": "下载模型",
			"settings.downloading": "正在下载 {model}…",
			"settings.downloadingUnknown": "正在下载模型…",
			"settings.downloadCancel": "取消下载",
			"settings.downloadDone": "{model} 已就绪并已选中。",
			"settings.downloadFailed": "模型下载失败。请检查网络连接后重试。",
			"settings.downloadAlreadyRunning": "已有模型正在下载。",
			"settings.downloadCancelled": "下载已取消。",
			"settings.downloadNone": "此 audio.cpp 安装没有列出其他兼容模型。",
			"settings.downloadUnavailableManager": "应用内下载需要 audio.cpp 的模型管理器。请安装完整的 audio.cpp 发行版，或在“高级选项”中指定其位置。",
			"settings.downloadUnavailablePython": "应用内下载需要原生模型管理器或 Python 3。请安装其中之一，或在“高级选项”中指定 Python 的位置。",
			"settings.downloadPythonLink": "从 python.org 下载 Python",
			"settings.guidedInstallPython": "通过引导会话安装 Python",
			"settings.guidedInstallAudioCpp": "通过引导会话安装 audio.cpp",
			"settings.guidedSessionOpened": "已打开一个新会话，安装说明已填入其消息框，可直接发送。请查看后再发送——发送前不会运行任何内容。",
			"settings.guidedPromptCopied": "无法从此处打开会话。安装说明已复制——将其粘贴到新对话中即可开始。",
			"settings.guidedPromptReady": "无法从此处打开会话。请将下面的说明复制到新对话中即可开始。",
			"settings.downloadUnavailableCatalog": "下载需要 audio.cpp 模型目录。请检查程序旁边是否存在 model_specs 文件夹。",
			"settings.installedHeading": "已安装的语音模型",
			"settings.installedIntro": "已保存在这台电脑上的语音模型。移除某个模型会删除其文件，并释放它占用的空间。",
			"settings.modelSizeOnDisk": "在这台电脑上占用 {size}",
			"settings.removeModel": "移除",
			"settings.removeConfirm": "要移除 {model} 吗？其文件将从这台电脑删除，并释放 {size}。",
			"settings.removeConfirmNoSize": "要移除 {model} 吗？其文件将从这台电脑删除。",
			"settings.removeConfirmButton": "移除模型",
			"settings.modelInUse": "当前模型。要移除它，请先在上方选择“自动”（或另一个模型）。",
			"settings.modelRemoved": "已移除 {model}。",
			"settings.modelRemovedFreed": "已移除 {model}，释放了 {size}。",
			"settings.modelRemoveFailed": "无法移除 {model}。请重试。",
			"settings.modelActiveCannotRemove": "该模型当前已选中。请在上方选择“自动”，然后再移除它。",
			"settings.downloadNeedsSize": "此模型约需 {size} 空间。",
			"settings.downloadSpaceFree": "模型存放处剩余 {free} 空间。",
			"settings.downloadInsufficientSpace": "空间不足：此模型约需 {size}，但模型存放处仅剩余 {free}。请移除其他模型或释放空间，然后重试。",
			"settings.downloadInsufficientSpaceShort": "模型存放处空间不足。请移除其他模型或释放空间，然后重试。",
			"settings.loading": "正在检查语音配置…",
			"settings.loadError": "无法加载语音设置。",
			"settings.retry": "重试",
			"settings.ready": "可在聊天输入框中开始听写。",
			"settings.notReady": "完成下方配置后即可启用听写。",
			"settings.diagnosticCopy": "复制诊断信息",
			"settings.diagnosticHeading": "Voice CLI 诊断",
			"settings.diagnosticHint": "用于错误报告。点击按钮将复制一个文本块并在下方显示——预览内容与复制的内容完全一致，请在粘贴前检查。它由本页已保存的设置生成，包含插件版本和配置状态：audio.cpp 程序与计算后端、模型目录、模型、模型文件夹、模型管理器与 Python，以及当前配置问题。仅此而已——不包含转写文本或音频。其中包含路径（可能显示您的用户名）；请从粘贴的文本中删除您不愿分享的内容。",
			"settings.diagnosticCopied": "诊断信息已复制。如有需要，请先查看预览，然后将其粘贴到您的错误报告中。",
			"settings.diagnosticCopyFailed": "无法自动复制。请选中下方诊断文本并手动复制。",
			"settings.diagnosticNone": "无",
			"settings.diagnosticPlugin": "插件版本: {version}",
			"settings.diagnosticCliPath": "audio.cpp 程序路径: {value}",
			"settings.diagnosticCliDetected": "检测到但未保存的 audio.cpp 程序: {path}（版本 {version}）",
			"settings.diagnosticBackends": "可用的计算后端: {value}",
			"settings.diagnosticActiveBackend": "当前计算后端: {value}",
			"settings.diagnosticCatalog": "模型目录: {value}",
			"settings.diagnosticFound": "已找到",
			"settings.diagnosticNotFound": "未找到",
			"settings.diagnosticModels": "已安装的模型: {installed}；可下载的模型: {downloadable}",
			"settings.diagnosticModel": "正在使用的模型: {value}",
			"settings.diagnosticModelAuto": "正在使用的模型: {model}（自动选择）",
			"settings.diagnosticModelNamed": "正在使用的模型: {model}",
			"settings.diagnosticModelsFolder": "模型文件夹: {value}",
			"settings.diagnosticServer": "持久的 audio.cpp 服务器：{value}",
			"settings.diagnosticServerOff": "关（每次听写都启动 audiocpp_cli）",
			"settings.diagnosticServerReady": "开，模型已加载且就绪",
			"settings.diagnosticServerStopped": "开，尚未启动（将在下一次听写时启动）",
			"settings.diagnosticServerStarting": "开，正在启动",
			"settings.diagnosticServerFailed": "开，但当前不可用（改用标准听写）",
			"settings.diagnosticManagerReady": "模型管理器: 就绪",
			"settings.diagnosticManagerNativeReady": "模型管理器: 就绪（原生程序: {path}）",
			"settings.diagnosticManagerPythonReady": "模型管理器: 就绪（Python 脚本: {path}；Python: {python}，版本 {version}）",
			"settings.diagnosticManagerNativeMissing": "模型管理器: 在 {path} 未找到原生程序",
			"settings.diagnosticManagerScriptMissing": "模型管理器: 在 {path} 未找到 Python 脚本",
			"settings.diagnosticManagerPythonMissing": "模型管理器: Python 脚本位于 {path}，但未找到 Python 3 解释器",
			"settings.diagnosticManagerNoCatalog": "模型管理器: 找到模型目录前不可用",
			"settings.diagnosticManagerUnavailable": "模型管理器: 不可用",
			"settings.diagnosticSetupIssue": "配置问题: {value}",
			"settings.diagnosticIssueNone": "无（已可进行听写）",
			"settings.diagnosticBannerHint": "复制诊断信息用于错误报告",
			"settings.diagnosticUnsaved": "尚未保存的更改未包含在内。",
			"settings.diagnosticStale": "自复制此诊断信息以来设置已更改。请再次复制以获取最新报告。",
			"settings.diagnosticIssueModelNone": "未安装任何兼容的语音模型。",
			"settings.diagnosticIssueModelMissing": "所选语音模型未安装在模型文件夹中。",
			"settings.diagnosticModelsFolderDefault": "模型文件夹: {value}（程序旁的默认文件夹）",
			"settings.languageCountOne": "{count} 种语言",
			"settings.languageCountMany": "{count} 种语言",
			"shortcut.dictate": "Voice CLI：开始或停止听写",
			"shortcut.undo": "Voice CLI：撤销上一次转写"
		};
		//#endregion
		//#region src/client/locales.ts
		/** Client locale dictionaries for the composer activity and the settings page. */
		const NS = "voiceCli";
		const en = {
			dictate: "Dictate with Voice CLI",
			starting: "Preparing the microphone…",
			recording: "Recording…",
			recordingLeft: "{time} left",
			pushToTalkHint: "Release the shortcut key when you are done speaking.",
			transcribing: "Transcribing…",
			cancel: "Cancel",
			stop: "Stop and transcribe",
			discard: "Discard recording",
			retry: "Try again",
			insert: "Insert",
			openSettings: "Open settings",
			dismiss: "Close",
			undoLast: "Undo last transcription",
			undoDone: "Last transcription undone.",
			undoFailed: "Could not undo the last transcription.",
			undoUnavailable: "There is no transcription to undo.",
			history: "Transcription history",
			historyEmpty: "No transcriptions yet. When you finish a dictation, its text is kept here, on this device only.",
			historyLocal: "Kept only in this browser, on this device. Nothing here is sent anywhere.",
			historyClear: "Clear history",
			historyClearConfirm: "Erase everything",
			historyCleared: "History cleared.",
			historyCopied: "Copied",
			historyCopy: "Copy transcription",
			historyClose: "Close history",
			quickOptions: "Voice options",
			quickOpenFullSettings: "Open full settings",
			quickSaveFailed: "Could not save that change. Your previous choice is still in effect.",
			quickModelNone: "No speech model is installed yet. Open the full settings below to download one.",
			quickModelMissing: "The selected speech model is not installed. Choose another one above, or open the full settings below to download it.",
			quickReadingVoiceNone: "No reading voice is installed yet. Open the full settings below to download one.",
			quickReadingVoiceMissing: "The selected reading voice is not installed. Choose another one above, or open the full settings below to download it.",
			"install.title": "Before you dictate: install audio.cpp",
			"install.body": "Voice CLI uses audio.cpp for local speech recognition. audio.cpp and its speech models are not included: download the latest official release, unpack the whole archive, and keep its folders beside the program.",
			"install.windows": "Download for Windows",
			"install.macos": "Download for macOS",
			"install.linux": "Download for Linux",
			"install.pickHeading": "Which file to download? The ellipsis stands for the version number.",
			"install.exampleWindows": "Windows x64, simplest (CPU)",
			"install.exampleWindowsCuda": "Windows x64 with NVIDIA GPU",
			"install.exampleMacApple": "macOS, Apple silicon",
			"install.exampleMacIntel": "macOS, Intel",
			"install.exampleLinux": "Linux x64, simplest (CPU)",
			"install.hint": "Download a file whose name contains bin, such as the examples above. Files containing lib are developer libraries, not the program. For CUDA, download both the bin and matching cudart archives and unpack them into the same folder. Unpack the whole archive and keep its folders beside the program.",
			"credits.poweredBy": "Powered by",
			"credits.createdBy": "created by",
			"credits.starPlugin": "Star Voice CLI on GitHub",
			setupChecking: "Checking voice setup…",
			setupNeeded: "Voice dictation needs a quick setup. Choose the audio.cpp program and an installed speech model in the plugin settings.",
			setupManual: "Open the Plugins page and choose Voice CLI to finish setup.",
			busy: "Another dictation is already running.",
			empty: "No speech was recognized. Try again.",
			tooShort: "That was too short. Hold on a little longer, then stop.",
			tooLong: "That recording was too long. Keep dictations under {minutes} minutes.",
			timeout: "Transcription took too long and was stopped. Try a shorter dictation, or a faster model or backend in settings.",
			failed: "Transcription failed. Check the voice settings and try again.",
			failedLong: "Transcription failed. Some speech models cannot handle recordings this long; try a shorter dictation or another model in settings.",
			modelMissing: "The selected speech model is no longer available. Choose it again in settings.",
			backendMissing: "The chosen compute backend is not available. Pick another one in settings.",
			permission: "Microphone access was blocked. Allow microphone access for DeepSeek Harness in the browser or system settings, then try again.",
			noDevice: "No microphone was found. Connect one and try again.",
			insecure: "The microphone needs a secure page. Open DeepSeek Harness on localhost or over HTTPS, then try again.",
			captureFailed: "Could not record audio. Try again.",
			decodeFailed: "Could not process the recording. Try again.",
			interrupted: "The microphone stopped unexpectedly. Try again.",
			conflict: "The draft changed while you were speaking. Insert the transcript or discard it.",
			noConnection: "The voice service did not answer. Try again.",
			listen: "Listen to the draft",
			listenMessage: "Listen to this message",
			speaking: "Preparing the reading voice…",
			playing: "Reading aloud…",
			stopListening: "Stop listening",
			listenEmpty: "Write something first, then listen to it read aloud.",
			listenNoModel: "Reading aloud needs a reading voice model. Download one below in the plugin settings, then listen again.",
			listenSetupNeeded: "Reading aloud needs the audio.cpp program to be set up first. Choose it in the plugin settings.",
			listenNoText: "Could not find this message’s text to read.",
			listenFailed: "Reading aloud failed. Check the reading voice in settings and try again.",
			listenTooLong: "That text is too long to read in one go. Shorten it, then try again.",
			listenTimeout: "Reading aloud took too long and was stopped. Try a shorter text.",
			autoReadFailed: "The transcript was inserted, but reading it aloud failed.",
			"settings.heading": "Voice dictation",
			"settings.intro": "Turn what you say into editable text in the chat draft using a local audio.cpp model. Nothing is sent to the cloud.",
			"settings.shortcutHint": "Start, stop, or undo dictation from the keyboard. Both Voice CLI commands can be changed in DSH's Keyboard shortcuts dialog.",
			"settings.shortcutAction": "Open keyboard shortcuts",
			"settings.shortcutUnavailable": "Could not open DSH's keyboard shortcuts here. Open them from DSH Settings instead.",
			"settings.cliLabel": "audio.cpp program",
			"settings.cliPlaceholder": "Full path to audiocpp_cli.exe",
			"settings.cliHelp": "The audio.cpp command-line program installed on this computer (audiocpp_cli.exe on Windows, audiocpp_cli on macOS and Linux).",
			"settings.chooseProgram": "Choose program…",
			"settings.cliDetect": "Detect automatically",
			"settings.cliDetecting": "Detecting…",
			"settings.cliDetectNotFound": "No audio.cpp program was found automatically. Enter the full path or choose the program instead.",
			"settings.cliDetectFailed": "Could not search for the audio.cpp program. Try again.",
			"settings.cliDetectHelp": "Not sure where the program is? Choose Detect automatically to look in the usual locations on this computer.",
			"settings.pastePath": "Paste path",
			"settings.pasteFailed": "Could not read the clipboard. Click the field and press Ctrl+V (⌘V on macOS) instead.",
			"settings.browseFolder": "Browse folder…",
			"settings.browseCliFailed": "Could not open the folder chooser. Try again.",
			"filePicker.title": "Choose the audio.cpp program",
			"filePicker.pathLabel": "Current folder",
			"filePicker.up": "Parent folder",
			"filePicker.drive": "Drive",
			"filePicker.loading": "Loading folder…",
			"filePicker.empty": "No subfolders or programs in this folder.",
			"filePicker.truncated": "This folder has too many items to show them all. Choose a more specific folder.",
			"filePicker.loadError": "Could not open this folder. Try again or choose another one.",
			"filePicker.choose": "Choose this program",
			"settings.modelsRootLabel": "Models folder",
			"settings.modelsRootPlaceholder": "Models folder inside the audio.cpp installation",
			"settings.modelsRootHelp": "Where downloaded speech models are stored. Leave empty to use the models folder beside the program.",
			"settings.modelLabel": "Speech model",
			"settings.modelAuto": "Automatic",
			"settings.modelHelp": "The model used to turn speech into text. Automatic picks a recommended installed model.",
			"settings.modelAutoCurrent": "Currently using {model}.",
			"settings.modelExplicitMissing": "The selected model is not installed in this models folder. Pick another one or download it below.",
			"settings.modelNone": "No compatible speech model is installed yet. Download one below.",
			"settings.languageLabel": "Language",
			"settings.languageAuto": "Automatic",
			"settings.languageHelp": "The spoken language. Automatic lets the model detect it; choosing a language can improve accuracy.",
			"settings.languageAutomaticOnly": "This model detects the spoken language automatically.",
			"settings.backendLabel": "Compute backend",
			"settings.backendAuto": "Automatic",
			"settings.backendAutoCurrent": "Currently using {backend}.",
			"settings.backendHelp": "Where the model runs. Automatic prefers the fastest available device.",
			"settings.readingVoiceLabel": "Reading voice",
			"settings.readingVoiceAuto": "Automatic",
			"settings.readingVoiceHelp": "The voice that reads text aloud — the draft listen button and the listen action on assistant messages. Reading stays on this computer; nothing is sent to the cloud. Automatic picks a recommended installed reading voice. Each take starts the voice model again, so expect a few seconds before the reading begins.",
			"settings.readingVoiceAutoCurrent": "Currently using {model}.",
			"settings.readingVoiceExplicitMissing": "The selected reading voice is not installed in this models folder. Pick another one or download it below.",
			"settings.readingVoiceNone": "No reading voice is installed yet. Download one below.",
			"settings.voiceLabel": "Voice",
			"settings.voiceAuto": "Model default",
			"settings.voiceHelp": "The built-in voice of the selected reading model. Leave on the model default unless you want another voice.",
			"settings.readingLanguageLabel": "Reading language",
			"settings.readingLanguageHelp": "The language of the text being read. Automatic lets the selected voice decide; for some voices an explicit language must match the voice.",
			"settings.ttsDownloadHeading": "Get a reading voice",
			"settings.ttsDownloadIntro": "Download a text-to-speech reading voice from audio.cpp’s catalog. Like the speech model, it is saved in the models folder above and runs only on this computer.",
			"settings.ttsDownloadLabel": "Reading voice to download",
			"settings.ttsDownloadButton": "Download reading voice",
			"settings.ttsDownloadDone": "{model} is ready and selected.",
			"settings.ttsDownloadNone": "No additional reading voice is listed by this audio.cpp installation.",
			"settings.ttsInstalledHeading": "Installed reading voices",
			"settings.ttsInstalledIntro": "Reading voices already on this computer. Removing one deletes its files and frees the space it uses.",
			"settings.ttsModelInUse": "Active reading voice. To remove it, choose Automatic (or another voice) in Reading voice above.",
			"settings.advanced": "Advanced",
			"settings.dictationModeLabel": "How the dictation shortcut works",
			"settings.dictationModeToggle": "Press once to start, press again to stop",
			"settings.dictationModePushToTalk": "Hold to speak, release to transcribe",
			"settings.dictationModeHelp": "With push-to-talk, hold the dictation shortcut while you speak and let go of its main key to transcribe. If a release is missed, for example when the window lost focus, use the stop button — or the maximum recording length, which still applies.",
			"settings.silenceStopLabel": "Stop recording on silence",
			"settings.silenceStopOff": "Off (stop manually)",
			"settings.silenceStop1Second": "After 1 second of silence",
			"settings.silenceStop2Seconds": "After 2 seconds of silence",
			"settings.silenceStop3Seconds": "After 3 seconds of silence",
			"settings.silenceStop5Seconds": "After 5 seconds of silence",
			"settings.silenceStopHelp": "Off by default: recording runs until you stop it (or reach the maximum length). When on, each stretch of speech is transcribed and inserted as you pause, and recording stops by itself after a second stretch of silence with no speech in between. Applies to the microphone button and toggle dictation; push-to-talk still stops when you release the key. Pauses inside a sentence are safe up to the chosen stretch.",
			"settings.silenceStopPushToTalkHelp": "Available in toggle mode only: with push-to-talk, dictation stops when you release the shortcut, so the silence stop does not apply. Your choice is kept and applies again if you switch back to toggle.",
			"settings.silenceStopHelpVadReady": "A speech-detection model is installed: silence before and after your words is also trimmed before transcription, so dictations start a little sooner. If detection ever fails, your recording is transcribed untrimmed.",
			"settings.silenceStopHelpVadMissing": "The automatic stop works without it, but trimming the silence around your words needs a small speech-detection model. Download it once and dictations get a little faster; without it, recordings are transcribed exactly as spoken.",
			"settings.silenceStopHelpVadUnavailable": "This audio.cpp version offers no speech-detection model in its catalog, so recordings are transcribed exactly as spoken. The automatic stop still works. A newer audio.cpp release adds one.",
			"settings.silenceStopVadDownloadButton": "Download speech-detection model",
			"settings.silenceStopVadReady": "{model} is ready. Silence around your words will be trimmed before transcription.",
			"settings.diagnosticSilenceStop": "Stop on silence: {value}",
			"settings.diagnosticVadModel": "Speech-detection model: {value}",
			"settings.autoReadAfterInsertLabel": "Read the transcript aloud after inserting it",
			"settings.autoReadAfterInsertHelp": "Off by default. When on, the text that was just inserted is read aloud as soon as dictation finishes — no extra click, and only the inserted text, never the whole draft. Each reading reloads the reading voice, so expect a few seconds before it starts. Starting a new dictation, or listening elsewhere, stops the reading. If no reading voice is installed or the reading fails, dictation finishes exactly as usual.",
			"settings.autoReadAfterInsertHelpNoVoice": "No reading voice is installed yet, so nothing will be read aloud until you download one under Get a reading voice below.",
			"settings.autoReadAssistantRepliesLabel": "Read assistant replies aloud automatically",
			"settings.autoReadAssistantRepliesHelp": "Off by default. When on, each assistant reply is read aloud as soon as it finishes — no extra click, and only the final reply text, never the thinking or tool calls above it. Replies already in the conversation are never read, and neither are older replies you scroll back to: only a reply that finishes while this page is open. It needs the read-aloud scope above to include assistant replies. It never speaks while you are dictating or while another reading is playing, and starting a new dictation stops it. Without a reading voice installed, or when a reply is too long to read, nothing is read and the conversation continues as usual. Each reading reloads the reading voice, so expect a few seconds before it starts.",
			"settings.autoReadAssistantRepliesHelpNoVoice": "No reading voice is installed yet, so nothing will be read aloud until you download one under Get a reading voice below.",
			"settings.readingScopeLabel": "Read-aloud scope",
			"settings.readingScopeHelp": "Composer Listen buttons and the automatic read-after-insert count as the draft; the Listen buttons on assistant replies count as replies.",
			"settings.readingScopeBoth": "Both",
			"settings.readingScopeDraft": "Chat draft only",
			"settings.readingScopeAssistant": "Assistant replies only",
			"settings.diagnosticAutoReadAfterInsert": "Read transcript after inserting: {value}",
			"settings.diagnosticAutoReadAssistantReplies": "Read assistant replies automatically: {value}",
			"settings.diagnosticReadingScope": "Read-aloud scope: {value}",
			"settings.maxDurationLabel": "Maximum recording length",
			"settings.maxDurationHelp": "How long one dictation may run. Recording stops cleanly at this length and transcribes what was recorded. Longer dictations take proportionally longer to transcribe, and some models work less accurately on very long recordings.",
			"settings.maxDuration2Minutes": "2 minutes",
			"settings.maxDuration5Minutes": "5 minutes",
			"settings.maxDuration10Minutes": "10 minutes",
			"settings.persistentServerLabel": "Use the persistent audio.cpp server",
			"settings.persistentServerOn": "On",
			"settings.persistentServerOff": "Off",
			"settings.persistentServerHelp": "Uses audiocpp_server instead of launching audiocpp_cli for each dictation: it keeps the speech model loaded between dictations, so the next dictation starts almost immediately. It also keeps more memory busy while DeepSeek Harness is open. If anything goes wrong, dictation automatically goes back to the standard way.",
			"settings.persistentServerReady": "The speech model is ready. Your next dictation will start almost immediately.",
			"settings.persistentServerFailed": "The speech model could not be kept ready right now. Dictation uses the standard way instead.",
			"settings.idleUnloadLabel": "Unload the speech model when idle",
			"settings.idleUnloadNever": "Never (keep it loaded)",
			"settings.idleUnload1Minute": "After 1 minute",
			"settings.idleUnload5Minutes": "After 5 minutes",
			"settings.idleUnload10Minutes": "After 10 minutes",
			"settings.idleUnload30Minutes": "After 30 minutes",
			"settings.idleUnloadHelp": "Frees the memory held by the speech model after this time without dictation, while the ready mode stays on. The next dictation takes a little longer while the model loads again.",
			"settings.idleUnloadHelpOff": "Works only when the persistent server option above is on.",
			"settings.pythonLabel": "Python for downloads",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "Optional Python 3 program used only for downloading models, when the native model manager is not present.",
			"settings.managerLabel": "Model manager",
			"settings.managerPlaceholder": "audiocpp_model_manager or tools/model_manager_v2.py beside the program",
			"settings.managerHelp": "Optional path to audio.cpp’s model manager, either the audiocpp_model_manager program or the model_manager_v2.py script. Leave empty to use the copy beside the program.",
			"settings.save": "Save settings",
			"settings.saving": "Saving…",
			"settings.saved": "Settings saved.",
			"settings.saveFailed": "Could not save settings. Try again.",
			"settings.downloadBusySave": "A model is downloading. Your changes will be saved when it finishes.",
			"settings.readOnly": "Settings are read-only in this profile.",
			"settings.cliFound": "Found audio.cpp {version}.",
			"settings.cliMissing": "No audio.cpp program was found at this path.",
			"settings.cliNotConfigured": "Enter the path to the audio.cpp program.",
			"settings.cliError": "The audio.cpp program could not be started. Check the path and try again.",
			"settings.catalogMissing": "The audio.cpp model catalog was not found. Check that model_specs sits beside the program or above the models folder.",
			"settings.backendUnavailable": "The chosen compute backend is not available on this computer.",
			"settings.downloadHeading": "Get a speech model",
			"settings.downloadIntro": "Download a speech-recognition model from audio.cpp’s catalog. Models are saved in the models folder above.",
			"settings.downloadLabel": "Model to download",
			"settings.downloadButton": "Download model",
			"settings.downloading": "Downloading {model}…",
			"settings.downloadingUnknown": "Downloading model…",
			"settings.downloadCancel": "Cancel download",
			"settings.downloadDone": "{model} is ready and selected.",
			"settings.downloadFailed": "The model download failed. Check your connection and try again.",
			"settings.downloadAlreadyRunning": "A model is already downloading.",
			"settings.downloadCancelled": "Download cancelled.",
			"settings.downloadNone": "No additional compatible model is listed by this audio.cpp installation.",
			"settings.downloadUnavailableManager": "In-app downloads need audio.cpp’s model manager. Install the full audio.cpp release or set the manager location under Advanced.",
			"settings.downloadUnavailablePython": "In-app downloads need the native model manager or Python 3. Install one of them, or set Python’s location under Advanced.",
			"settings.downloadPythonLink": "Download Python from python.org",
			"settings.guidedInstallPython": "Install Python with a guided session",
			"settings.guidedInstallAudioCpp": "Install audio.cpp with a guided session",
			"settings.guidedSessionOpened": "A new session opened with the installation instructions in its message box, ready to send. Review them, then send — nothing runs until you send.",
			"settings.guidedPromptCopied": "A session could not be opened from here. The installation instructions were copied — paste them into a new chat to start.",
			"settings.guidedPromptReady": "A session could not be opened from here. Copy the instructions below into a new chat to start.",
			"settings.downloadUnavailableCatalog": "Downloads need audio.cpp’s model catalog. Check that the model_specs folder is present beside the program.",
			"settings.installedHeading": "Installed speech models",
			"settings.installedIntro": "Speech models already on this computer. Removing one deletes its files and frees the space it uses.",
			"settings.modelSizeOnDisk": "{size} on this computer",
			"settings.removeModel": "Remove",
			"settings.removeConfirm": "Remove {model}? Its files will be deleted from this computer, freeing {size}.",
			"settings.removeConfirmNoSize": "Remove {model}? Its files will be deleted from this computer.",
			"settings.removeConfirmButton": "Remove model",
			"settings.modelInUse": "Active model. To remove it, choose Automatic (or another model) in Recognition model above.",
			"settings.modelRemoved": "{model} removed.",
			"settings.modelRemovedFreed": "{model} removed, freeing {size}.",
			"settings.modelRemoveFailed": "Could not remove {model}. Try again.",
			"settings.modelActiveCannotRemove": "That model is currently selected. Choose Automatic above, then remove it.",
			"settings.downloadNeedsSize": "This model needs about {size} of space.",
			"settings.downloadSpaceFree": "{free} is free where models are stored.",
			"settings.downloadInsufficientSpace": "Not enough space: this model needs about {size}, but only {free} is free where models are stored. Remove another model or free up space, then try again.",
			"settings.downloadInsufficientSpaceShort": "Not enough space where models are stored. Remove another model or free up space, then try again.",
			"settings.loading": "Checking voice setup…",
			"settings.loadError": "Could not load voice settings.",
			"settings.retry": "Retry",
			"settings.ready": "Ready to dictate from the chat composer.",
			"settings.notReady": "Finish setup below to enable dictation.",
			"settings.diagnosticCopy": "Copy diagnostic",
			"settings.diagnosticHeading": "Voice CLI diagnostic",
			"settings.diagnosticHint": "For a bug report. Clicking the button copies a text block and shows it below — the preview is exactly what was copied, so check it before pasting it. It is built from the saved settings on this page and contains the plugin version and setup state: audio.cpp program and compute backends, model catalog, models, models folder, model manager and Python, and the current setup problem. Nothing else — no transcription and no audio. Paths are included (they may show your user name); remove anything you do not want to share from the pasted text.",
			"settings.diagnosticCopied": "Diagnostic copied. Check the preview if you like, then paste it into your bug report.",
			"settings.diagnosticCopyFailed": "Could not copy automatically. Select the diagnostic text below and copy it yourself.",
			"settings.diagnosticNone": "none",
			"settings.diagnosticPlugin": "Plugin version: {version}",
			"settings.diagnosticCliPath": "audio.cpp program path: {value}",
			"settings.diagnosticCliDetected": "audio.cpp program detected but not saved: {path} (version {version})",
			"settings.diagnosticBackends": "Compute backends available: {value}",
			"settings.diagnosticActiveBackend": "Active compute backend: {value}",
			"settings.diagnosticCatalog": "Model catalog: {value}",
			"settings.diagnosticFound": "found",
			"settings.diagnosticNotFound": "not found",
			"settings.diagnosticModels": "Installed models: {installed}; downloadable models offered: {downloadable}",
			"settings.diagnosticModel": "Model in use: {value}",
			"settings.diagnosticModelAuto": "Model in use: {model} (chosen automatically)",
			"settings.diagnosticModelNamed": "Model in use: {model}",
			"settings.diagnosticModelsFolder": "Models folder: {value}",
			"settings.diagnosticServer": "Persistent audio.cpp server: {value}",
			"settings.diagnosticServerOff": "off (audiocpp_cli is launched for each dictation)",
			"settings.diagnosticServerReady": "on, warm and ready",
			"settings.diagnosticServerStopped": "on, not started yet (starts on the next dictation)",
			"settings.diagnosticServerStarting": "on, starting now",
			"settings.diagnosticServerFailed": "on but unavailable right now (standard dictation is used instead)",
			"settings.diagnosticManagerReady": "Model manager: ready",
			"settings.diagnosticManagerNativeReady": "Model manager: ready (native program at {path})",
			"settings.diagnosticManagerPythonReady": "Model manager: ready (Python script at {path}; Python: {python}, version {version})",
			"settings.diagnosticManagerNativeMissing": "Model manager: native program not found at {path}",
			"settings.diagnosticManagerScriptMissing": "Model manager: Python script not found at {path}",
			"settings.diagnosticManagerPythonMissing": "Model manager: Python script at {path}, but no Python 3 interpreter was found",
			"settings.diagnosticManagerNoCatalog": "Model manager: unavailable until the model catalog is found",
			"settings.diagnosticManagerUnavailable": "Model manager: unavailable",
			"settings.diagnosticSetupIssue": "Setup problem: {value}",
			"settings.diagnosticIssueNone": "none (ready to dictate)",
			"settings.diagnosticBannerHint": "Copy a diagnostic for a bug report",
			"settings.diagnosticUnsaved": "Changes that have not been saved yet are not included.",
			"settings.diagnosticStale": "Settings have changed since this diagnostic was copied. Copy it again for an up-to-date report.",
			"settings.diagnosticIssueModelNone": "No compatible speech model is installed.",
			"settings.diagnosticIssueModelMissing": "The selected speech model is not installed in the models folder.",
			"settings.diagnosticModelsFolderDefault": "Models folder: {value} (default folder beside the program)",
			"settings.diagnosticTtsModels": "Reading voices: {installed} installed; {downloadable} downloadable",
			"settings.diagnosticTtsModel": "Reading voice in use: {value}",
			"settings.diagnosticTtsModelAuto": "Reading voice in use: {model} (chosen automatically)",
			"settings.diagnosticTtsModelNamed": "Reading voice in use: {model}",
			"settings.languageCountOne": "{count} language",
			"settings.languageCountMany": "{count} languages",
			"shortcut.dictate": "Voice CLI: start or stop dictation",
			"shortcut.undo": "Voice CLI: undo last transcription"
		};
		const fr = {
			dictate: "Dicter avec Voice CLI",
			starting: "Préparation du micro…",
			recording: "Enregistrement…",
			recordingLeft: "plus que {time}",
			pushToTalkHint: "Relâchez la touche du raccourci quand vous avez terminé de parler.",
			transcribing: "Transcription…",
			cancel: "Annuler",
			stop: "Arrêter et transcrire",
			discard: "Abandonner l’enregistrement",
			retry: "Réessayer",
			insert: "Insérer",
			openSettings: "Ouvrir les réglages",
			dismiss: "Fermer",
			undoLast: "Annuler la dernière transcription",
			undoDone: "Dernière transcription annulée.",
			undoFailed: "Impossible d’annuler la dernière transcription.",
			undoUnavailable: "Aucune transcription à annuler.",
			history: "Historique des transcriptions",
			historyEmpty: "Aucune transcription pour le moment. Quand vous terminez une dictée, son texte est conservé ici, sur cet appareil uniquement.",
			historyLocal: "Conservé uniquement dans ce navigateur, sur cet appareil. Rien n’est envoyé ailleurs.",
			historyClear: "Effacer l’historique",
			historyClearConfirm: "Tout effacer",
			historyCleared: "Historique effacé.",
			historyCopied: "Copié",
			historyCopy: "Copier la transcription",
			historyClose: "Fermer l’historique",
			quickOptions: "Options vocales",
			quickOpenFullSettings: "Ouvrir les réglages complets",
			quickSaveFailed: "Impossible d’enregistrer ce changement. Votre choix précédent reste actif.",
			quickModelNone: "Aucun modèle vocal n’est encore installé. Ouvrez les réglages complets ci-dessous pour en télécharger un.",
			quickModelMissing: "Le modèle vocal sélectionné n’est pas installé. Choisissez-en un autre ci-dessus, ou ouvrez les réglages complets ci-dessous pour le télécharger.",
			quickReadingVoiceNone: "Aucune voix de lecture n’est encore installée. Ouvrez les réglages complets ci-dessous pour en télécharger une.",
			quickReadingVoiceMissing: "La voix de lecture sélectionnée n’est pas installée. Choisissez-en une autre ci-dessus, ou ouvrez les réglages complets ci-dessous pour la télécharger.",
			"install.title": "Avant de dicter : installez audio.cpp",
			"install.body": "Voice CLI utilise audio.cpp pour reconnaître la parole localement. audio.cpp et ses modèles vocaux ne sont pas inclus : téléchargez la dernière version officielle, décompressez toute l’archive et conservez ses dossiers à côté du programme.",
			"install.windows": "Télécharger pour Windows",
			"install.macos": "Télécharger pour macOS",
			"install.linux": "Télécharger pour Linux",
			"install.pickHeading": "Quel fichier télécharger ? Les points de suspension représentent le numéro de version.",
			"install.exampleWindows": "Windows x64, le plus simple (CPU)",
			"install.exampleWindowsCuda": "Windows x64 avec GPU NVIDIA",
			"install.exampleMacApple": "macOS, Apple silicon",
			"install.exampleMacIntel": "macOS, Intel",
			"install.exampleLinux": "Linux x64, le plus simple (CPU)",
			"install.hint": "Téléchargez un fichier dont le nom contient bin, comme dans les exemples ci-dessus. Les fichiers contenant lib sont des bibliothèques pour développeurs, pas le programme. Pour CUDA, téléchargez l’archive bin et l’archive cudart correspondante, puis décompressez-les dans le même dossier. Décompressez toute l’archive et conservez ses dossiers à côté du programme.",
			"credits.poweredBy": "Propulsé par",
			"credits.createdBy": "créé par",
			"credits.starPlugin": "Mettre une étoile à Voice CLI sur GitHub",
			setupChecking: "Vérification de la configuration vocale…",
			setupNeeded: "La dictée vocale doit être configurée. Choisissez le programme audio.cpp et un modèle vocal installé dans les réglages du plugin.",
			setupManual: "Ouvrez la page Plugins et choisissez Voice CLI pour terminer la configuration.",
			busy: "Une autre dictée est déjà en cours.",
			empty: "Aucune parole n’a été reconnue. Réessayez.",
			tooShort: "C’est trop court. Parlez un peu plus longtemps avant d’arrêter.",
			tooLong: "L’enregistrement est trop long. Limitez la dictée à moins de {minutes} minutes.",
			timeout: "La transcription a pris trop de temps et a été arrêtée. Essayez une dictée plus courte, ou un modèle ou un moteur plus rapide dans les réglages.",
			failed: "La transcription a échoué. Vérifiez les réglages vocaux et réessayez.",
			failedLong: "La transcription a échoué. Certains modèles vocaux ne gèrent pas des enregistrements aussi longs ; essayez une dictée plus courte ou un autre modèle dans les réglages.",
			modelMissing: "Le modèle vocal sélectionné n’est plus disponible. Choisissez-le à nouveau dans les réglages.",
			backendMissing: "Le moteur de calcul choisi n’est pas disponible. Choisissez-en un autre dans les réglages.",
			permission: "L’accès au micro a été refusé. Autorisez le micro pour DeepSeek Harness dans le navigateur ou les réglages système, puis réessayez.",
			noDevice: "Aucun micro n’a été trouvé. Branchez-en un et réessayez.",
			insecure: "Le micro nécessite une page sécurisée. Ouvrez DeepSeek Harness sur localhost ou en HTTPS, puis réessayez.",
			captureFailed: "Impossible d’enregistrer l’audio. Réessayez.",
			decodeFailed: "Impossible de traiter l’enregistrement. Réessayez.",
			interrupted: "Le micro s’est arrêté de façon inattendue. Réessayez.",
			conflict: "Le brouillon a changé pendant votre dictée. Insérez la transcription ou abandonnez-la.",
			noConnection: "Le service vocal n’a pas répondu. Réessayez.",
			listen: "Écouter le brouillon",
			listenMessage: "Écouter ce message",
			speaking: "Préparation de la voix de lecture…",
			playing: "Lecture en cours…",
			stopListening: "Arrêter la lecture",
			listenEmpty: "Écrivez d’abord quelque chose, puis écoutez-le lu à voix haute.",
			listenNoModel: "La lecture à voix haute demande un modèle de voix de lecture. Téléchargez-en un dans les réglages du plugin, puis écoutez à nouveau.",
			listenSetupNeeded: "La lecture à voix haute demande d’abord la configuration du programme audio.cpp. Choisissez-le dans les réglages du plugin.",
			listenNoText: "Impossible de retrouver le texte de ce message à lire.",
			listenFailed: "La lecture à voix haute a échoué. Vérifiez la voix de lecture dans les réglages et réessayez.",
			listenTooLong: "Ce texte est trop long pour une seule lecture. Raccourcissez-le, puis réessayez.",
			listenTimeout: "La lecture à voix haute a pris trop de temps et a été arrêtée. Essayez un texte plus court.",
			autoReadFailed: "La transcription a été insérée, mais sa lecture à voix haute a échoué.",
			"settings.heading": "Dictée vocale",
			"settings.intro": "Transformez ce que vous dites en texte modifiable dans le brouillon du chat grâce à un modèle audio.cpp local. Rien n’est envoyé dans le cloud.",
			"settings.shortcutHint": "Lancez, arrêtez ou annulez la dictée au clavier. Les deux commandes Voice CLI se modifient dans la boîte de dialogue Raccourcis clavier de DSH.",
			"settings.shortcutAction": "Ouvrir les raccourcis clavier",
			"settings.shortcutUnavailable": "Impossible d’ouvrir les raccourcis clavier de DSH ici. Ouvrez-les depuis les Réglages de DSH.",
			"settings.cliLabel": "Programme audio.cpp",
			"settings.cliPlaceholder": "Chemin complet vers audiocpp_cli.exe",
			"settings.cliHelp": "Le programme en ligne de commande audio.cpp installé sur cet ordinateur (audiocpp_cli.exe sous Windows, audiocpp_cli sous macOS et Linux).",
			"settings.chooseProgram": "Choisir le programme…",
			"settings.cliDetect": "Détecter automatiquement",
			"settings.cliDetecting": "Détection…",
			"settings.cliDetectNotFound": "Aucun programme audio.cpp trouvé automatiquement. Indiquez le chemin complet ou choisissez le programme.",
			"settings.cliDetectFailed": "Impossible de rechercher le programme audio.cpp. Réessayez.",
			"settings.cliDetectHelp": "Vous ne savez pas où se trouve le programme ? Choisissez Détecter automatiquement pour chercher aux emplacements habituels sur cet ordinateur.",
			"settings.pastePath": "Coller le chemin",
			"settings.pasteFailed": "Impossible de lire le presse-papiers. Cliquez dans le champ et faites Ctrl+V (⌘V sur macOS).",
			"settings.browseFolder": "Choisir un dossier…",
			"settings.browseCliFailed": "Impossible d’ouvrir le sélecteur de dossier. Réessayez.",
			"filePicker.title": "Choisir le programme audio.cpp",
			"filePicker.pathLabel": "Dossier actuel",
			"filePicker.up": "Dossier parent",
			"filePicker.drive": "Lecteur",
			"filePicker.loading": "Chargement du dossier…",
			"filePicker.empty": "Aucun sous-dossier ni programme dans ce dossier.",
			"filePicker.truncated": "Ce dossier contient trop d’éléments pour tous les afficher. Choisissez un dossier plus précis.",
			"filePicker.loadError": "Impossible d’ouvrir ce dossier. Réessayez ou choisissez-en un autre.",
			"filePicker.choose": "Choisir ce programme",
			"settings.modelsRootLabel": "Dossier des modèles",
			"settings.modelsRootPlaceholder": "Dossier des modèles de l’installation audio.cpp",
			"settings.modelsRootHelp": "Emplacement des modèles téléchargés. Laissez vide pour utiliser le dossier models à côté du programme.",
			"settings.modelLabel": "Modèle de reconnaissance",
			"settings.modelAuto": "Automatique",
			"settings.modelHelp": "Le modèle utilisé pour transcrire la parole. Automatique choisit un modèle installé recommandé.",
			"settings.modelAutoCurrent": "Utilise actuellement {model}.",
			"settings.modelExplicitMissing": "Le modèle sélectionné n’est pas installé dans ce dossier. Choisissez-en un autre ou téléchargez-le ci-dessous.",
			"settings.modelNone": "Aucun modèle vocal compatible n’est installé. Téléchargez-en un ci-dessous.",
			"settings.languageLabel": "Langue",
			"settings.languageAuto": "Automatique",
			"settings.languageHelp": "Langue parlée. Automatique laisse le modèle la détecter ; choisir une langue peut améliorer la précision.",
			"settings.languageAutomaticOnly": "Ce modèle détecte automatiquement la langue parlée.",
			"settings.backendLabel": "Moteur de calcul",
			"settings.backendAuto": "Automatique",
			"settings.backendAutoCurrent": "Utilise actuellement {backend}.",
			"settings.backendHelp": "Là où le modèle s’exécute. Automatique privilégie le périphérique le plus rapide disponible.",
			"settings.readingVoiceLabel": "Voix de lecture",
			"settings.readingVoiceAuto": "Automatique",
			"settings.readingVoiceHelp": "La voix qui lit les textes à voix haute — le bouton d’écoute du brouillon et l’action d’écoute des messages de l’assistant. La lecture reste sur cet ordinateur ; rien n’est envoyé dans le cloud. Automatique choisit une voix de lecture installée recommandée. Chaque lecture redémarre le modèle vocal : comptez quelques secondes avant le début de la lecture.",
			"settings.readingVoiceAutoCurrent": "Utilise actuellement {model}.",
			"settings.readingVoiceExplicitMissing": "La voix de lecture sélectionnée n’est pas installée dans ce dossier. Choisissez-en une autre ou téléchargez-la ci-dessous.",
			"settings.readingVoiceNone": "Aucune voix de lecture n’est encore installée. Téléchargez-en une ci-dessous.",
			"settings.voiceLabel": "Voix",
			"settings.voiceAuto": "Défaut du modèle",
			"settings.voiceHelp": "La voix intégrée du modèle de lecture sélectionné. Laissez le défaut du modèle si vous ne voulez pas changer de voix.",
			"settings.readingLanguageLabel": "Langue de lecture",
			"settings.readingLanguageHelp": "La langue du texte lu. Automatique laisse la voix sélectionnée décider ; avec certaines voix, une langue explicite doit correspondre à la voix.",
			"settings.ttsDownloadHeading": "Obtenir une voix de lecture",
			"settings.ttsDownloadIntro": "Téléchargez une voix de lecture text-to-speech depuis le catalogue d’audio.cpp. Comme le modèle vocal, elle est enregistrée dans le dossier des modèles ci-dessus et ne tourne que sur cet ordinateur.",
			"settings.ttsDownloadLabel": "Voix de lecture à télécharger",
			"settings.ttsDownloadButton": "Télécharger la voix de lecture",
			"settings.ttsDownloadDone": "{model} est prête et sélectionnée.",
			"settings.ttsDownloadNone": "Aucune autre voix de lecture n’est proposée par cette installation d’audio.cpp.",
			"settings.ttsInstalledHeading": "Voix de lecture installées",
			"settings.ttsInstalledIntro": "Voix de lecture déjà sur cet ordinateur. En retirer une supprime ses fichiers et libère la place qu’elle occupe.",
			"settings.ttsModelInUse": "Voix de lecture active. Pour la retirer, choisissez d’abord « Automatique » (ou une autre voix) dans « Voix de lecture » ci-dessus.",
			"settings.advanced": "Options avancées",
			"settings.dictationModeLabel": "Fonctionnement du raccourci de dictée",
			"settings.dictationModeToggle": "Appuyer une fois pour commencer, une seconde fois pour arrêter",
			"settings.dictationModePushToTalk": "Maintenir pour parler, relâcher pour transcrire",
			"settings.dictationModeHelp": "En mode maintien, gardez le raccourci de dictée enfoncé pendant que vous parlez et relâchez sa touche principale pour transcrire. Si un relâchement n’est pas détecté, par exemple quand la fenêtre a perdu le focus, utilisez le bouton d’arrêt — ou la durée maximale d’enregistrement, qui continue de s’appliquer.",
			"settings.silenceStopLabel": "Arrêter l’enregistrement sur le silence",
			"settings.silenceStopOff": "Désactivé (arrêt manuel)",
			"settings.silenceStop1Second": "Après 1 seconde de silence",
			"settings.silenceStop2Seconds": "Après 2 secondes de silence",
			"settings.silenceStop3Seconds": "Après 3 secondes de silence",
			"settings.silenceStop5Seconds": "Après 5 secondes de silence",
			"settings.silenceStopHelp": "Désactivé par défaut : l’enregistrement continue jusqu’à ce que vous l’arrêtiez (ou la durée maximale). Une fois activé, chaque passage parlé est transcrit et inséré dès que vous faites une pause, et l’enregistrement s’arrête tout seul après un second silence sans parole entre-temps. S’applique au bouton du microphone et à la dictée en bascule ; le mode maintien continue de s’arrêter au relâchement de la touche. Les pauses dans une phrase sont sans risque jusqu’à la durée choisie.",
			"settings.silenceStopPushToTalkHelp": "Disponible uniquement en mode bascule : avec le maintien pour parler, la dictée s’arrête au relâchement du raccourci, l’arrêt sur silence ne s’applique donc pas. Votre réglage est conservé et s’appliquera à nouveau si vous revenez au mode bascule.",
			"settings.silenceStopHelpVadReady": "Un modèle de détection de la parole est installé : le silence avant et après vos mots est aussi retiré avant la transcription, pour des dictées un peu plus rapides. Si la détection échoue un jour, votre enregistrement est transcrit tel quel.",
			"settings.silenceStopHelpVadMissing": "L’arrêt automatique fonctionne sans lui, mais retirer le silence autour de vos mots demande un petit modèle de détection de la parole. Téléchargez-le une fois et les dictées seront un peu plus rapides ; sans lui, les enregistrements sont transcrits tels que prononcés.",
			"settings.silenceStopHelpVadUnavailable": "Votre version d’audio.cpp ne propose aucun modèle de détection de la parole dans son catalogue ; les enregistrements sont donc transcrits tels que prononcés. L’arrêt automatique continue de fonctionner. Une version plus récente d’audio.cpp en ajoute un.",
			"settings.silenceStopVadDownloadButton": "Télécharger le modèle de détection",
			"settings.silenceStopVadReady": "{model} est prêt. Le silence autour de vos mots sera retiré avant la transcription.",
			"settings.diagnosticSilenceStop": "Arrêt sur silence : {value}",
			"settings.diagnosticVadModel": "Modèle de détection de la parole : {value}",
			"settings.autoReadAfterInsertLabel": "Lire la transcription après insertion",
			"settings.autoReadAfterInsertHelp": "Désactivé par défaut. Quand il est activé, le texte qui vient d’être inséré est lu à voix haute dès la fin de la dictée — sans clic supplémentaire, et uniquement le texte inséré, jamais le brouillon entier. Chaque lecture recharge la voix de lecture : comptez quelques secondes avant le début. Commencer une nouvelle dictée ou écouter ailleurs arrête la lecture. Sans voix de lecture installée, ou si la lecture échoue, la dictée se termine exactement comme d’habitude.",
			"settings.autoReadAfterInsertHelpNoVoice": "Aucune voix de lecture n’est encore installée : rien ne sera lu à voix haute tant que vous n’en aurez pas téléchargé une dans « Obtenir une voix de lecture » ci-dessous.",
			"settings.autoReadAssistantRepliesLabel": "Lire automatiquement les réponses de l’assistant",
			"settings.autoReadAssistantRepliesHelp": "Désactivé par défaut. Quand il est activé, chaque réponse de l’assistant est lue à voix haute dès qu’elle se termine — sans clic supplémentaire, et uniquement le texte final de la réponse, jamais la réflexion ni les appels d’outils au-dessus. Les réponses déjà présentes dans la conversation ne sont jamais lues, pas plus que les anciennes réponses que vous retrouvez en remontant l’historique : seule une réponse qui se termine pendant que cette page est ouverte est lue. La portée de lecture ci-dessus doit inclure les réponses de l’assistant. Rien n’est lu pendant que vous dictez ni pendant une autre lecture, et commencer une nouvelle dictée arrête la lecture. Sans voix de lecture installée, ou si une réponse est trop longue à lire, rien n’est lu et la conversation continue comme d’habitude. Chaque lecture recharge la voix de lecture : comptez quelques secondes avant le début.",
			"settings.autoReadAssistantRepliesHelpNoVoice": "Aucune voix de lecture n’est encore installée : rien ne sera lu à voix haute tant que vous n’en aurez pas téléchargé une dans « Obtenir une voix de lecture » ci-dessous.",
			"settings.readingScopeLabel": "Portée de la lecture à voix haute",
			"settings.readingScopeHelp": "Les boutons Écouter du composer et la lecture automatique après insertion relèvent du brouillon ; les boutons Écouter des réponses de l’assistant relèvent des réponses.",
			"settings.readingScopeBoth": "Les deux",
			"settings.readingScopeDraft": "Brouillon du chat uniquement",
			"settings.readingScopeAssistant": "Réponses de l’assistant uniquement",
			"settings.diagnosticAutoReadAfterInsert": "Lecture de la transcription après insertion : {value}",
			"settings.diagnosticAutoReadAssistantReplies": "Lire automatiquement les réponses de l’assistant : {value}",
			"settings.diagnosticReadingScope": "Portée de la lecture à voix haute : {value}",
			"settings.maxDurationLabel": "Durée maximale d’enregistrement",
			"settings.maxDurationHelp": "Durée maximale d’une dictée. L’enregistrement s’arrête proprement à cette durée et transcrit ce qui a été enregistré. Une dictée plus longue prend proportionnellement plus de temps à transcrire, et certains modèles sont moins précis sur les très longs enregistrements.",
			"settings.maxDuration2Minutes": "2 minutes",
			"settings.maxDuration5Minutes": "5 minutes",
			"settings.maxDuration10Minutes": "10 minutes",
			"settings.persistentServerLabel": "Utiliser le serveur audio.cpp persistant",
			"settings.persistentServerOn": "Activé",
			"settings.persistentServerOff": "Désactivé",
			"settings.persistentServerHelp": "Utilise audiocpp_server au lieu de lancer audiocpp_cli à chaque dictée : il garde le modèle vocal chargé entre les dictées, pour que la suivante démarre presque immédiatement. Utilise aussi plus de mémoire tant que DeepSeek Harness est ouvert. En cas de problème, la dictée revient automatiquement au fonctionnement standard.",
			"settings.persistentServerReady": "Le modèle vocal est prêt. Votre prochaine dictée démarrera presque immédiatement.",
			"settings.persistentServerFailed": "Le modèle vocal ne peut pas être gardé prêt pour le moment. La dictée utilise le fonctionnement standard.",
			"settings.idleUnloadLabel": "Décharger le modèle vocal après inactivité",
			"settings.idleUnloadNever": "Jamais (le garder chargé)",
			"settings.idleUnload1Minute": "Après 1 minute",
			"settings.idleUnload5Minutes": "Après 5 minutes",
			"settings.idleUnload10Minutes": "Après 10 minutes",
			"settings.idleUnload30Minutes": "Après 30 minutes",
			"settings.idleUnloadHelp": "Libère la mémoire occupée par le modèle vocal après ce délai sans dictée, tout en gardant le mode prêt actif. La dictée suivante prend un peu plus de temps pendant le rechargement du modèle.",
			"settings.idleUnloadHelpOff": "S’applique uniquement lorsque le serveur persistant ci-dessus est activé.",
			"settings.pythonLabel": "Python pour les téléchargements",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "Programme Python 3 facultatif utilisé uniquement pour télécharger des modèles, lorsque le gestionnaire natif n’est pas présent.",
			"settings.managerLabel": "Gestionnaire de modèles",
			"settings.managerPlaceholder": "audiocpp_model_manager ou tools/model_manager_v2.py à côté du programme",
			"settings.managerHelp": "Chemin facultatif vers le gestionnaire de modèles d’audio.cpp, le programme audiocpp_model_manager ou le script model_manager_v2.py. Laissez vide pour utiliser la copie à côté du programme.",
			"settings.save": "Enregistrer les réglages",
			"settings.saving": "Enregistrement…",
			"settings.saved": "Réglages enregistrés.",
			"settings.saveFailed": "Impossible d’enregistrer les réglages. Réessayez.",
			"settings.downloadBusySave": "Un modèle est en cours de téléchargement. Vos modifications seront enregistrées à la fin du téléchargement.",
			"settings.readOnly": "Les réglages sont en lecture seule dans ce profil.",
			"settings.cliFound": "audio.cpp {version} détecté.",
			"settings.cliMissing": "Aucun programme audio.cpp trouvé à cet emplacement.",
			"settings.cliNotConfigured": "Indiquez le chemin du programme audio.cpp.",
			"settings.cliError": "Le programme audio.cpp n’a pas pu démarrer. Vérifiez le chemin et réessayez.",
			"settings.catalogMissing": "Le catalogue de modèles d’audio.cpp est introuvable. Vérifiez que model_specs se trouve à côté du programme ou au-dessus du dossier des modèles.",
			"settings.backendUnavailable": "Le moteur de calcul choisi n’est pas disponible sur cet ordinateur.",
			"settings.downloadHeading": "Obtenir un modèle vocal",
			"settings.downloadIntro": "Téléchargez un modèle de reconnaissance vocale depuis le catalogue d’audio.cpp. Les modèles sont enregistrés dans le dossier des modèles ci-dessus.",
			"settings.downloadLabel": "Modèle à télécharger",
			"settings.downloadButton": "Télécharger le modèle",
			"settings.downloading": "Téléchargement de {model}…",
			"settings.downloadingUnknown": "Téléchargement du modèle…",
			"settings.downloadCancel": "Annuler le téléchargement",
			"settings.downloadDone": "{model} est prêt et sélectionné.",
			"settings.downloadFailed": "Le téléchargement du modèle a échoué. Vérifiez votre connexion et réessayez.",
			"settings.downloadAlreadyRunning": "Un modèle est déjà en cours de téléchargement.",
			"settings.downloadCancelled": "Téléchargement annulé.",
			"settings.downloadNone": "Aucun autre modèle compatible n’est proposé par cette installation d’audio.cpp.",
			"settings.downloadUnavailableManager": "Les téléchargements intégrés nécessitent le gestionnaire de modèles d’audio.cpp. Installez la distribution complète ou indiquez son emplacement dans Options avancées.",
			"settings.downloadUnavailablePython": "Les téléchargements intégrés nécessitent le gestionnaire natif ou Python 3. Installez l’un des deux ou indiquez l’emplacement de Python dans Options avancées.",
			"settings.downloadPythonLink": "Télécharger Python sur python.org",
			"settings.guidedInstallPython": "Installer Python avec une session guidée",
			"settings.guidedInstallAudioCpp": "Installer audio.cpp avec une session guidée",
			"settings.guidedSessionOpened": "Une nouvelle session s’est ouverte avec les instructions d’installation dans sa zone de message, prêtes à envoyer. Relisez-les, puis envoyez — rien ne se lance avant l’envoi.",
			"settings.guidedPromptCopied": "Impossible d’ouvrir une session depuis ici. Les instructions d’installation ont été copiées — collez-les dans une nouvelle conversation pour commencer.",
			"settings.guidedPromptReady": "Impossible d’ouvrir une session depuis ici. Copiez les instructions ci-dessous dans une nouvelle conversation pour commencer.",
			"settings.downloadUnavailableCatalog": "Les téléchargements nécessitent le catalogue de modèles d’audio.cpp. Vérifiez que le dossier model_specs est présent à côté du programme.",
			"settings.installedHeading": "Modèles vocaux installés",
			"settings.installedIntro": "Modèles vocaux déjà sur cet ordinateur. En retirer un supprime ses fichiers et libère la place qu’il occupe.",
			"settings.modelSizeOnDisk": "{size} sur cet ordinateur",
			"settings.removeModel": "Retirer",
			"settings.removeConfirm": "Retirer {model} ? Ses fichiers seront supprimés de cet ordinateur, ce qui libérera {size}.",
			"settings.removeConfirmNoSize": "Retirer {model} ? Ses fichiers seront supprimés de cet ordinateur.",
			"settings.removeConfirmButton": "Retirer le modèle",
			"settings.modelInUse": "Modèle actif. Pour le retirer, choisissez d’abord « Automatique » (ou un autre modèle) dans « Modèle de reconnaissance » ci-dessus.",
			"settings.modelRemoved": "{model} retiré.",
			"settings.modelRemovedFreed": "{model} retiré, {size} libérés.",
			"settings.modelRemoveFailed": "Impossible de retirer {model}. Réessayez.",
			"settings.modelActiveCannotRemove": "Ce modèle est actuellement sélectionné. Choisissez Automatique ci-dessus, puis retirez-le.",
			"settings.downloadNeedsSize": "Ce modèle nécessite environ {size} de place.",
			"settings.downloadSpaceFree": "{free} est libre à l’emplacement des modèles.",
			"settings.downloadInsufficientSpace": "Place insuffisante : ce modèle nécessite environ {size}, mais seulement {free} est libre à l’emplacement des modèles. Retirez un autre modèle ou libérez de la place, puis réessayez.",
			"settings.downloadInsufficientSpaceShort": "Place insuffisante à l’emplacement des modèles. Retirez un autre modèle ou libérez de la place, puis réessayez.",
			"settings.loading": "Vérification de la configuration vocale…",
			"settings.loadError": "Impossible de charger les réglages vocaux.",
			"settings.retry": "Réessayer",
			"settings.ready": "Prêt à dicter depuis la zone de saisie du chat.",
			"settings.notReady": "Terminez la configuration ci-dessous pour activer la dictée.",
			"settings.diagnosticCopy": "Copier le diagnostic",
			"settings.diagnosticHeading": "Diagnostic Voice CLI",
			"settings.diagnosticHint": "Pour un rapport de bug. Le bouton copie un bloc de texte et l’affiche ci-dessous — l’aperçu est exactement ce qui a été copié : vérifiez-le avant de le coller. Il est construit à partir des réglages enregistrés sur cette page et contient la version du plugin et l’état de configuration : programme audio.cpp et moteurs de calcul, catalogue de modèles, modèles, dossier des modèles, gestionnaire de modèles et Python, et le problème de configuration actuel. Rien d’autre — aucune transcription ni aucun audio. Les chemins sont inclus (ils peuvent montrer votre nom d’utilisateur) ; retirez du texte collé ce que vous ne voulez pas partager.",
			"settings.diagnosticCopied": "Diagnostic copié. Vérifiez l’aperçu si vous voulez, puis collez-le dans votre rapport de bug.",
			"settings.diagnosticCopyFailed": "Copie automatique impossible. Sélectionnez le texte du diagnostic ci-dessous et copiez-le vous-même.",
			"settings.diagnosticNone": "aucun",
			"settings.diagnosticPlugin": "Version du plugin : {version}",
			"settings.diagnosticCliPath": "Chemin du programme audio.cpp : {value}",
			"settings.diagnosticCliDetected": "Programme audio.cpp détecté mais non enregistré : {path} (version {version})",
			"settings.diagnosticBackends": "Moteurs de calcul disponibles : {value}",
			"settings.diagnosticActiveBackend": "Moteur de calcul actif : {value}",
			"settings.diagnosticCatalog": "Catalogue de modèles : {value}",
			"settings.diagnosticFound": "trouvé",
			"settings.diagnosticNotFound": "introuvable",
			"settings.diagnosticModels": "Modèles installés : {installed} ; modèles téléchargeables proposés : {downloadable}",
			"settings.diagnosticModel": "Modèle utilisé : {value}",
			"settings.diagnosticModelAuto": "Modèle utilisé : {model} (choisi automatiquement)",
			"settings.diagnosticModelNamed": "Modèle utilisé : {model}",
			"settings.diagnosticModelsFolder": "Dossier des modèles : {value}",
			"settings.diagnosticServer": "Serveur audio.cpp persistant : {value}",
			"settings.diagnosticServerOff": "désactivé (audiocpp_cli est lancé à chaque dictée)",
			"settings.diagnosticServerReady": "activé, modèle chargé et prêt",
			"settings.diagnosticServerStopped": "activé, pas encore démarré (démarre à la prochaine dictée)",
			"settings.diagnosticServerStarting": "activé, démarrage en cours",
			"settings.diagnosticServerFailed": "activé mais indisponible pour le moment (dictée standard utilisée)",
			"settings.diagnosticManagerReady": "Gestionnaire de modèles : prêt",
			"settings.diagnosticManagerNativeReady": "Gestionnaire de modèles : prêt (programme natif : {path})",
			"settings.diagnosticManagerPythonReady": "Gestionnaire de modèles : prêt (script Python : {path} ; Python : {python}, version {version})",
			"settings.diagnosticManagerNativeMissing": "Gestionnaire de modèles : programme natif introuvable à {path}",
			"settings.diagnosticManagerScriptMissing": "Gestionnaire de modèles : script Python introuvable à {path}",
			"settings.diagnosticManagerPythonMissing": "Gestionnaire de modèles : script Python à {path}, mais aucun interpréteur Python 3 trouvé",
			"settings.diagnosticManagerNoCatalog": "Gestionnaire de modèles : indisponible tant que le catalogue de modèles est introuvable",
			"settings.diagnosticManagerUnavailable": "Gestionnaire de modèles : indisponible",
			"settings.diagnosticSetupIssue": "Problème de configuration : {value}",
			"settings.diagnosticIssueNone": "aucun (prêt à dicter)",
			"settings.diagnosticBannerHint": "Copier un diagnostic pour un rapport de bug",
			"settings.diagnosticUnsaved": "Les modifications pas encore enregistrées ne sont pas incluses.",
			"settings.diagnosticStale": "Les réglages ont changé depuis la copie de ce diagnostic. Copiez-le à nouveau pour un rapport à jour.",
			"settings.diagnosticIssueModelNone": "Aucun modèle vocal compatible n’est installé.",
			"settings.diagnosticIssueModelMissing": "Le modèle vocal sélectionné n’est pas installé dans le dossier des modèles.",
			"settings.diagnosticModelsFolderDefault": "Dossier des modèles : {value} (dossier par défaut à côté du programme)",
			"settings.diagnosticTtsModels": "Voix de lecture : {installed} installées ; {downloadable} téléchargeables",
			"settings.diagnosticTtsModel": "Voix de lecture utilisée : {value}",
			"settings.diagnosticTtsModelAuto": "Voix de lecture utilisée : {model} (choisie automatiquement)",
			"settings.diagnosticTtsModelNamed": "Voix de lecture utilisée : {model}",
			"settings.languageCountOne": "{count} langue",
			"settings.languageCountMany": "{count} langues",
			"shortcut.dictate": "Voice CLI : démarrer ou arrêter la dictée",
			"shortcut.undo": "Voice CLI : annuler la dernière transcription"
		};
		//#endregion
		//#region src/client/player.ts
		let current;
		/** Stop whatever is playing right now (its owner is notified). */
		function stopCurrentPlayback() {
			const playback = current;
			current = void 0;
			playback?.stop();
		}
		/**
		* Play one synthesized WAV blob now, stopping any playback already running.
		* Returns a stop function for this playback; calling it (or
		* stopCurrentPlayback) pauses, rewinds, unloads the object URL, and fires
		* the owner's onStopped exactly once.
		*/
		function playAudioBlob(blob, handlers = {}) {
			stopCurrentPlayback();
			const audio = new Audio();
			const url = URL.createObjectURL(blob);
			audio.src = url;
			audio.preload = "auto";
			let settled = false;
			const playback = { stop() {
				if (settled) return;
				settled = true;
				if (current === playback) current = void 0;
				try {
					audio.pause();
				} catch {}
				audio.removeAttribute("src");
				try {
					audio.load();
				} catch {}
				URL.revokeObjectURL(url);
				handlers.onStopped?.();
			} };
			current = playback;
			audio.addEventListener("ended", () => playback.stop());
			audio.addEventListener("error", () => {
				if (settled) return;
				playback.stop();
				handlers.onError?.();
			});
			audio.play().catch(() => {
				if (settled) return;
				playback.stop();
				handlers.onError?.();
			});
			return () => playback.stop();
		}
		//#endregion
		//#region src/client/styles.ts
		/** Scoped styles for the composer activity and the plugin settings page. */
		const CLIENT_CSS = `
.vc-root { display: inline-flex; align-items: center; gap: 2px; min-width: 0; max-width: 100%; }
.vc-root--expanded { display: flex; flex: 1 1 auto; width: 100%; align-items: center; }
.vc-srOnly { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.vc-trigger { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; flex: none; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; transition: background-color .15s ease, color .15s ease; }
.vc-trigger:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.vc-trigger:active:not(:disabled) { background: var(--dsw-alias-interactive-bg-active); }
.vc-trigger:disabled { opacity: .45; cursor: default; }
.vc-trigger:focus-visible, .vc-round:focus-visible, .vc-primary:focus-visible, .vc-secondary:focus-visible, .vc-ghost:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }

.vc-activity { display: flex; align-items: center; gap: 10px; width: 100%; min-width: 0; min-height: 34px; }
.vc-activity[data-feedback="true"] { flex-wrap: wrap; row-gap: 4px; padding: 2px 0; }
.vc-round { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; flex: none; border: 0; border-radius: 50%; background: var(--dsw-specific-selector); color: var(--dsw-alias-label-primary); cursor: pointer; transition: background-color .15s ease, opacity .15s ease; }
.vc-round:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid); }
.vc-round:disabled { opacity: .5; cursor: default; }
.vc-round--stop { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.vc-round--stop:hover:not(:disabled) { background: var(--dsw-alias-button-primary-fill); opacity: .88; }
.vc-dot { width: 8px; height: 8px; flex: none; border-radius: 50%; background: var(--dsw-alias-state-error-primary); animation: vc-pulse 1.4s ease-in-out infinite; }
.vc-spinner { width: 13px; height: 13px; flex: none; box-sizing: border-box; border: 2px solid var(--dsw-alias-border-l1); border-top-color: var(--dsw-alias-label-secondary); border-radius: 50%; animation: vc-spin .8s linear infinite; }
.vc-statusText { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.vc-statusText[data-ending="true"] { color: var(--dsw-alias-state-error-primary); font-weight: 600; }
.vc-message { flex: 1 1 180px; min-width: 0; margin: 0; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.vc-message[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.vc-feedbackActions { display: flex; align-items: center; gap: 6px; margin-left: auto; flex: none; }
.vc-primary, .vc-secondary, .vc-ghost { font: inherit; cursor: pointer; border-radius: 8px; transition: background-color .15s ease, opacity .15s ease; }
.vc-primary { border: 0; padding: 7px 14px; font-size: 12px; font-weight: 500; line-height: 1.3; background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }
.vc-primary:hover:not(:disabled) { opacity: .9; }
.vc-primary:disabled { opacity: .5; cursor: default; }
.vc-secondary { border: 0.5px solid var(--dsw-alias-border-l1); padding: 6px 12px; font-size: 12px; line-height: 1.3; background: transparent; color: var(--dsw-alias-label-primary); }
.vc-secondary:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.vc-secondary:disabled { opacity: .5; cursor: default; }
.vc-ghost { border: 0; padding: 5px 8px; font-size: 12px; line-height: 1.3; background: transparent; color: var(--dsw-alias-link); }
.vc-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.vc-ghost:disabled { opacity: .5; cursor: default; }

.vc-historyPanel { position: fixed; z-index: 1000; display: flex; flex-direction: column; width: min(340px, calc(100vw - 16px)); max-height: min(420px, calc(100vh - 24px)); box-sizing: border-box; padding: 10px 12px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); box-shadow: 0 14px 44px rgba(0, 0, 0, .28); font-size: 12px; line-height: 1.45; }
.vc-historyHead { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 8px; }
.vc-historyTitle { font-size: 13px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-historyClose { width: 26px; height: 26px; }
.vc-historyLocal { margin: 0 0 8px; color: var(--dsw-alias-label-tertiary); }
.vc-historyEmpty { margin: 4px 0 6px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.vc-historyList { list-style: none; display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; overflow-y: auto; min-height: 0; }
.vc-historyRow { display: flex; align-items: flex-start; gap: 8px; width: 100%; box-sizing: border-box; padding: 8px 9px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; text-align: left; cursor: pointer; }
.vc-historyRow:hover { background: var(--dsw-alias-interactive-bg-hover); }
.vc-historyRow:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.vc-historyRow[data-copied="true"] { background: var(--dsw-alias-interactive-bg-hover); }
.vc-historyText { flex: 1; min-width: 0; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.vc-historyMeta { display: flex; align-items: center; gap: 3px; flex: none; padding-top: 2px; font-size: 11px; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
.vc-historyRow[data-copied="true"] .vc-historyMeta { color: var(--dsw-alias-state-success-primary); }
.vc-historyCopyIcon { flex: none; padding-top: 2px; color: var(--dsw-alias-label-tertiary); }
.vc-historyRow[data-copied="true"] .vc-historyCopyIcon { color: var(--dsw-alias-state-success-primary); }
.vc-listenAction { display: inline-flex; align-items: center; gap: 6px; }
.vc-listenNotice { font-size: 12px; line-height: 1.45; color: var(--dsw-alias-state-error-primary); }
.vc-historyFoot { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px; padding-top: 10px; }
.vc-historyClear { color: var(--dsw-alias-state-error-primary); }
.vc-quickPanel { max-height: min(560px, calc(100vh - 24px)); }
.vc-quickSection { display: flex; flex-direction: column; gap: 8px; padding-bottom: 10px; margin-bottom: 4px; border-bottom: 0.5px solid var(--dsw-alias-border-l1); }
.vc-quickField { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.vc-quickLabel { font-weight: 500; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-quickLoading { display: flex; align-items: center; gap: 8px; margin: 2px 0; color: var(--dsw-alias-label-secondary); }
.vc-quickRetry { display: flex; }
.vc-quickHistory { display: flex; flex-direction: column; min-height: 0; flex: 1 1 auto; }
.vc-quickHistory .vc-historyList { flex: 1 1 auto; }
.vc-quickFoot { display: flex; justify-content: flex-end; padding-top: 10px; margin-top: 2px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.vc-settings { display: flex; flex-direction: column; gap: 16px; margin: 8px 0 18px; padding: 16px 0 14px; border-top: 0.5px solid var(--dsw-alias-border-l1); border-bottom: 0.5px solid var(--dsw-alias-border-l1); font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.vc-settingsHead { display: flex; flex-direction: column; gap: 4px; }
.vc-settingsTitle { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-settingsIntro { margin: 0; max-width: 68ch; color: var(--dsw-alias-label-secondary); }
.vc-shortcutHelp { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; }
.vc-linkAction { display: inline-flex; align-items: center; gap: 3px; padding: 0; border: 0; background: transparent; color: var(--dsw-alias-link); font: inherit; font-size: 12px; font-weight: 500; line-height: 1.45; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 2px; cursor: pointer; }
.vc-linkAction:hover { text-decoration-thickness: 2px; }
.vc-linkAction:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 2px; }
.vc-install { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border: 0.5px solid var(--dsw-alias-border-l1); border-left: 3px solid var(--dsw-alias-state-business-primary); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); }
.vc-installTitle { margin: 0; font-size: 13px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-installBody { margin: 0; max-width: 72ch; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.vc-installLinks { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.vc-installExamples { display: flex; flex-direction: column; gap: 6px; padding: 9px 10px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.vc-installExamplesHeading { margin: 0; font-size: 12px; font-weight: 600; line-height: 1.45; color: var(--dsw-alias-label-primary); }
.vc-installList { display: flex; flex-direction: column; gap: 4px; margin: 0; }
.vc-installRow { display: grid; grid-template-columns: minmax(150px, 0.85fr) minmax(0, 2fr); gap: 2px 10px; align-items: baseline; }
.vc-installRow dt { font-size: 12px; line-height: 1.55; color: var(--dsw-alias-label-secondary); }
.vc-installRow dd { margin: 0; min-width: 0; font-size: 12px; line-height: 1.75; overflow-wrap: anywhere; }
.vc-installRow code { padding: 1px 4px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 4px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; overflow-wrap: anywhere; }
.vc-installExamples .vc-help { margin: 0; }
.vc-credits { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-top: 2px; }
.vc-creditBadge { display: inline-flex; align-items: center; gap: 8px; padding: 5px 14px 5px 6px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.4; text-decoration: none; }
.vc-creditBadge:hover { background: var(--dsw-alias-interactive-bg-hover); }
.vc-creditBadge:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.vc-creditAvatar { border-radius: 50%; flex: none; background: var(--dsw-alias-bg-layer-1); }
.vc-creditBadgeName { font-weight: 600; }
.vc-creditBadgeBy { color: var(--dsw-alias-label-secondary); }
.vc-settingsHeadRow { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 14px; }
.vc-starButton { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; text-decoration: none; flex: none; }
.vc-starButton:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.vc-starIcon { display: inline-flex; color: #e3b341; }
.vc-platformLink { display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-link); font-size: 12px; font-weight: 500; line-height: 1.35; text-decoration: none; transition: background-color .15s ease; }
.vc-platformLink:hover { background: var(--dsw-alias-interactive-bg-hover); }
.vc-platformLink:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.vc-banner { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-secondary); }
.vc-bannerDot { width: 8px; height: 8px; margin-top: 4px; flex: none; border-radius: 50%; background: var(--dsw-alias-state-warn-primary); }
.vc-banner[data-tone="ok"] .vc-bannerDot { background: var(--dsw-alias-state-success-primary); }
.vc-banner[data-tone="error"] .vc-bannerDot { background: var(--dsw-alias-state-error-primary); }
.vc-bannerText { min-width: 0; overflow-wrap: anywhere; }
.vc-form { display: grid; gap: 14px; }
.vc-field { display: grid; grid-template-columns: minmax(150px, 210px) minmax(0, 1fr); column-gap: 18px; row-gap: 4px; align-items: start; }
.vc-fieldLabel { padding-top: 6px; font-weight: 500; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-fieldControl { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.vc-input, .vc-select { box-sizing: border-box; width: 100%; min-height: 32px; margin: 0; padding: 6px 10px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; line-height: 1.4; }
.vc-pathRow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.vc-pathRow .vc-input { flex: 1 1 160px; width: auto; min-width: 0; }
.vc-iconButton { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; flex: none; padding: 0; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; transition: background-color .15s ease, color .15s ease; }
.vc-iconButton:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
.vc-iconButton:disabled { opacity: .5; cursor: default; }
.vc-browseButton { display: inline-flex; align-items: center; gap: 5px; flex: none; min-height: 32px; }
.vc-iconButton:focus-visible, .vc-browseButton:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.vc-arrowGlyph { font-size: 16px; line-height: 1; font-weight: 600; }
.vc-pickerOverlay { position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(0, 0, 0, .42); }
.vc-pickerDialog { display: flex; flex-direction: column; width: min(620px, 100%); max-height: min(620px, calc(100vh - 48px)); min-height: 0; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); box-shadow: 0 18px 52px rgba(0, 0, 0, .32); font-family: inherit; font-size: 13px; line-height: 1.45; }
.vc-pickerDialog:focus { outline: none; }
.vc-pickerHeader { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 16px 8px; }
.vc-pickerTitle { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; }
.vc-pickerPathRow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 0 16px 10px; }
.vc-pickerPathRow .vc-input { flex: 1 1 220px; width: auto; min-width: 0; }
.vc-pickerDrive { flex: 0 1 94px; width: auto; min-width: 84px; }
.vc-pickerScroll { flex: 1 1 auto; min-height: 130px; overflow: auto; margin: 0 16px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.vc-fileList { list-style: none; display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 4px; }
.vc-fileList li { margin: 0; padding: 0; }
.vc-fileRow { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 9px; border: 0; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; text-align: left; cursor: pointer; }
.vc-fileRow:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.vc-fileRow:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
.vc-fileRow:disabled { opacity: .55; cursor: default; }
.vc-fileRow[data-kind="file"] svg { color: var(--dsw-alias-link); }
.vc-fileRow[data-kind="file"][aria-pressed="true"] { background: var(--dsw-alias-interactive-bg-hover); box-shadow: inset 0 0 0 1px var(--dsw-alias-brand-primary); }
.vc-fileName { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.vc-pickerEmpty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 130px; margin: 0; padding: 16px; box-sizing: border-box; text-align: center; color: var(--dsw-alias-label-tertiary); font-size: 12px; }
.vc-pickerNotice { margin: 8px 16px 0; }
.vc-pickerFooter { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 12px 16px 14px; }
.vc-pickerFooter .vc-secondary, .vc-pickerFooter .vc-primary { min-height: 32px; }
.vc-input::placeholder { color: var(--dsw-alias-label-tertiary); opacity: 1; }
.vc-input:hover:not(:disabled), .vc-select:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); }
.vc-input:focus-visible, .vc-select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; border-color: var(--dsw-alias-brand-primary); }
.vc-input:disabled, .vc-select:disabled { opacity: .55; cursor: default; }
.vc-help { margin: 0; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-tertiary); }
.vc-errorText { margin: 0; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; }
.vc-successText { margin: 0; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-state-success-primary); }
.vc-advanced { border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 10px 12px; }
.vc-advanced > summary { cursor: pointer; font-weight: 500; color: var(--dsw-alias-label-secondary); user-select: none; }
.vc-advanced > summary:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; border-radius: 4px; }
.vc-advancedBody { display: grid; gap: 12px; margin-top: 12px; }
.vc-download { display: flex; flex-direction: column; gap: 10px; padding-top: 14px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.vc-diagnostic { display: flex; flex-direction: column; gap: 10px; padding-top: 14px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.vc-diagnosticText { box-sizing: border-box; width: 100%; margin: 0; padding: 9px 10px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11px; line-height: 1.55; resize: vertical; }
.vc-diagnosticText:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; border-color: var(--dsw-alias-brand-primary); }
.vc-guidedInstall { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin-top: 6px; }
.vc-guidedInstall .vc-diagnosticText { align-self: stretch; }
.vc-installed { display: flex; flex-direction: column; gap: 10px; padding-top: 14px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.vc-modelList { list-style: none; display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 2px; max-height: 340px; overflow-y: auto; }
.vc-modelRow { display: flex; flex-direction: column; gap: 6px; padding: 9px 10px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.vc-modelMain { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.vc-modelLabel { flex: 1 1 160px; min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
.vc-modelMeta { display: flex; flex-wrap: wrap; gap: 2px 12px; }
.vc-removeButton { color: var(--dsw-alias-state-error-primary); }
.vc-removeButton:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
.vc-removeButton:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.vc-removeConfirm { display: flex; flex-direction: column; gap: 6px; }
.vc-removeConfirm .vc-help { color: var(--dsw-alias-label-secondary); }
.vc-subTitle { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-downloadIntro { margin: 0; max-width: 68ch; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); }
.vc-downloadRow { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.vc-downloadRow .vc-select { flex: 1 1 240px; width: auto; }
.vc-downloadStatus { display: flex; flex-direction: column; gap: 6px; }
.vc-progress { width: 100%; height: 6px; border-radius: 999px; background: var(--dsw-alias-border-l1); overflow: hidden; }
.vc-progressBar { height: 100%; border-radius: inherit; background: var(--dsw-alias-state-business-primary); transition: width .2s ease; }
.vc-progressBar[data-indeterminate="true"] { width: 35%; animation: vc-indeterminate 1.4s ease-in-out infinite; }
.vc-settingsFooter { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.vc-settingsLoading { display: flex; align-items: center; gap: 8px; min-height: 34px; font-size: 12px; color: var(--dsw-alias-label-secondary); }

@keyframes vc-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .35; } }
@keyframes vc-spin { to { transform: rotate(360deg); } }
@keyframes vc-indeterminate { 0% { transform: translateX(-110%); } 100% { transform: translateX(320%); } }
@media (max-width: 640px) {
  .vc-field { grid-template-columns: minmax(0, 1fr); row-gap: 4px; }
  .vc-fieldLabel { padding-top: 0; }
  .vc-feedbackActions { margin-left: 0; }
  .vc-installRow { grid-template-columns: minmax(0, 1fr); gap: 1px; }
  .vc-pickerOverlay { padding: 12px; }
  .vc-pickerDialog { max-height: calc(100vh - 24px); }
}
@media (prefers-reduced-motion: reduce) {
  .vc-dot, .vc-spinner, .vc-progressBar[data-indeterminate="true"] { animation: none; }
  .vc-progressBar { transition: none; }
  .vc-trigger, .vc-round, .vc-primary, .vc-secondary, .vc-ghost { transition: none; }
  .vc-platformLink { transition: none; }
  .vc-iconButton { transition: none; }
}
`;
		//#endregion
		//#region src/client/ListenMessageButton.tsx
		/**
		* Per-message "Listen" action for finalized assistant messages, registered
		* on the `conversation.chat.assistant-actions` slot.
		*
		* The slot hands this component only the durable message id, so the text to
		* read is resolved from the rendered message around the button (see
		* assistantTextForAction in controls.ts). Synthesis is the same local
		* one-shot path as the composer listen button: the text goes to the Host's
		* /speak route, the returned WAV plays from a local object URL, and no
		* network request beyond this machine's own Host is ever made. When no
		* reading voice is installed the button explains the prerequisite and
		* offers the plugin settings, exactly like the composer surface.
		*
		* The same button also carries the automatic reading of freshly finalized
		* replies (opt-in, see assistant-auto-read.ts): when the conversation store
		* reports this turn just closed, the button speaks its own final text once,
		* silently — no notice, no retry — and never while dictation is capturing
		* or another reading owns the voice. A click always wins over the
		* automatic path and discards its hint.
		*/
		function ListenMessageButton(props) {
			const t = typeof props.t === "function" ? props.t : (key, params) => {
				const template = en[key] ?? key;
				return params === void 0 ? template : template.replace(/\{(\w+)\}/g, (match, name) => params[name] === void 0 ? match : String(params[name]));
			};
			const [phase, setPhase] = (0, react.useState)("idle");
			const [notice, setNotice] = (0, react.useState)(null);
			const [scope, setScope] = (0, react.useState)(void 0);
			const rootRef = (0, react.useRef)(null);
			const generationRef = (0, react.useRef)(0);
			const abortRef = (0, react.useRef)(void 0);
			const stopRef = (0, react.useRef)(void 0);
			const readingKeyRef = (0, react.useRef)(void 0);
			readingKeyRef.current ??= createReadingKey("listen");
			const phaseRef = (0, react.useRef)("idle");
			const autoReadingRef = (0, react.useRef)(false);
			(0, react.useEffect)(() => {
				phaseRef.current = phase;
			}, [phase]);
			(0, react.useEffect)(() => {
				let cancelled = false;
				fetchStatus(false).then((status) => {
					if (!cancelled) setScope(normalizeReadAloudScope(status.settings?.readAloudScope));
				}).catch(() => {
					if (!cancelled) setScope("both");
				});
				return () => {
					cancelled = true;
				};
			}, []);
			const releaseClaimIfCurrent = (0, react.useCallback)((generation) => {
				if (generation !== generationRef.current) return;
				releaseAssistantReading(readingKeyRef.current);
			}, []);
			const stopListening = (0, react.useCallback)(() => {
				generationRef.current += 1;
				abortRef.current?.abort();
				abortRef.current = void 0;
				stopRef.current?.();
				stopRef.current = void 0;
				autoReadingRef.current = false;
				releaseAssistantReading(readingKeyRef.current);
				setPhase("idle");
			}, []);
			(0, react.useEffect)(() => stopListening, [stopListening]);
			const failWith = (0, react.useCallback)((next, generation) => {
				if (generation !== generationRef.current) return;
				abortRef.current = void 0;
				releaseAssistantReading(readingKeyRef.current);
				setPhase("idle");
				setNotice(next);
			}, []);
			const listen = (0, react.useCallback)(async () => {
				stopCurrentPlayback();
				stopRef.current = void 0;
				const generation = ++generationRef.current;
				const sessionKey = props.sessionId ?? "";
				const turn = assistantTurnOf(rootRef.current);
				if (sessionKey !== "" && turn !== null) discardPendingAssistantRead(sessionKey, turn);
				forceClaimAssistantReading(readingKeyRef.current);
				autoReadingRef.current = false;
				setNotice(null);
				const text = assistantTextForAction(rootRef.current);
				if (text === "") {
					releaseClaimIfCurrent(generation);
					setNotice({
						key: "listenNoText",
						action: "none"
					});
					return;
				}
				setPhase("synthesizing");
				const abort = new AbortController();
				abortRef.current = abort;
				try {
					const status = await fetchStatus(false, abort.signal);
					if (generation !== generationRef.current) return;
					if (normalizeReadAloudScope(status.settings?.readAloudScope) === "draft") {
						releaseClaimIfCurrent(generation);
						setPhase("idle");
						return;
					}
					if (status.cli.state !== "ready") {
						failWith({
							key: "listenSetupNeeded",
							action: "settings"
						}, generation);
						return;
					}
					if (status.ttsModelId === "") {
						failWith({
							key: "listenNoModel",
							action: "settings"
						}, generation);
						return;
					}
					const blob = await speakText(text, abort.signal);
					if (generation !== generationRef.current) return;
					abortRef.current = void 0;
					stopRef.current = playAudioBlob(blob, {
						onStopped: () => {
							if (generation === generationRef.current) {
								releaseAssistantReading(readingKeyRef.current);
								setPhase("idle");
							}
						},
						onError: () => {
							if (generation === generationRef.current) {
								releaseAssistantReading(readingKeyRef.current);
								setPhase("idle");
								setNotice({
									key: "listenFailed",
									action: "none"
								});
							}
						}
					});
					if (generation !== generationRef.current) {
						stopRef.current?.();
						stopRef.current = void 0;
						return;
					}
					setPhase("playing");
				} catch (error) {
					if (generation !== generationRef.current) return;
					releaseClaimIfCurrent(generation);
					if (error instanceof DOMException && error.name === "AbortError") return;
					const code = failureCode(error);
					if (code === "cancelled") {
						setPhase("idle");
						return;
					}
					if (code === "model-missing") failWith({
						key: "listenNoModel",
						action: "settings"
					}, generation);
					else if (code === "text-too-long") failWith({
						key: "listenTooLong",
						action: "none"
					}, generation);
					else if (code === "network" || code === "forbidden") failWith({
						key: "noConnection",
						action: "none"
					}, generation);
					else if (code === "not-configured" || code === "cli-missing" || code === "catalog-missing" || code === "backend-unavailable") failWith({
						key: "listenSetupNeeded",
						action: "settings"
					}, generation);
					else failWith({
						key: "listenFailed",
						action: "none"
					}, generation);
				}
			}, [
				failWith,
				props.sessionId,
				releaseClaimIfCurrent
			]);
			/**
			* Speak this reply because its turn just finalized, when every guard
			* passes. Completely silent: a missing voice or program, an over-long
			* reply, and any synthesis or playback failure end the reading without a
			* notice, exactly like a reply that was never going to be read.
			*/
			const listenAutomatically = (0, react.useCallback)(async () => {
				autoReadingRef.current = true;
				stopCurrentPlayback();
				stopRef.current = void 0;
				const generation = ++generationRef.current;
				setNotice(null);
				const text = assistantTextForAction(rootRef.current);
				if (text === "" || text.length > 12e3) {
					autoReadingRef.current = false;
					releaseClaimIfCurrent(generation);
					return;
				}
				setPhase("synthesizing");
				const abort = new AbortController();
				abortRef.current = abort;
				try {
					const status = await fetchStatus(false, abort.signal);
					if (generation !== generationRef.current) return;
					if (normalizeAutoReadAssistantReplies(status.settings?.autoReadAssistantReplies) !== "on" || normalizeReadAloudScope(status.settings?.readAloudScope) === "draft" || status.cli.state !== "ready" || status.ttsModelId === "") {
						autoReadingRef.current = false;
						releaseClaimIfCurrent(generation);
						setPhase("idle");
						return;
					}
					const blob = await speakText(text, abort.signal);
					if (generation !== generationRef.current) return;
					abortRef.current = void 0;
					stopRef.current = playAudioBlob(blob, {
						onStopped: () => {
							if (generation === generationRef.current) {
								autoReadingRef.current = false;
								releaseAssistantReading(readingKeyRef.current);
								setPhase("idle");
							}
						},
						onError: () => {
							if (generation === generationRef.current) {
								autoReadingRef.current = false;
								releaseAssistantReading(readingKeyRef.current);
								setPhase("idle");
							}
						}
					});
					if (generation !== generationRef.current) {
						stopRef.current?.();
						stopRef.current = void 0;
						return;
					}
					setPhase("playing");
				} catch {
					if (generation !== generationRef.current) return;
					autoReadingRef.current = false;
					releaseClaimIfCurrent(generation);
					setPhase("idle");
				}
			}, [releaseClaimIfCurrent]);
			/**
			* Attempt the automatic reading for this button's turn. A mount attempt
			* only counts a hint finalized within the freshness window (scrolling
			* back to an old reply stays silent); an attempt triggered by a live
			* coordinator event has no age limit, so a button that waited behind a
			* dictation or another reading still speaks when the way clears.
			*/
			const tryStartAutoRead = (0, react.useCallback)((source) => {
				if (phaseRef.current !== "idle" || autoReadingRef.current) return;
				const sessionKey = props.sessionId ?? "";
				if (sessionKey === "" || rootRef.current === null) return;
				const turn = assistantTurnOf(rootRef.current);
				if (turn === null) return;
				if (claimPendingAssistantRead(sessionKey, turn, readingKeyRef.current, source === "mount" ? 3e4 : Number.POSITIVE_INFINITY) === "start") listenAutomatically();
			}, [listenAutomatically, props.sessionId]);
			(0, react.useEffect)(() => {
				const sessionKey = props.sessionId ?? "";
				return subscribeAssistantAutoRead((event) => {
					if (event.kind === "dictation-started") {
						if (event.sessionId === sessionKey && autoReadingRef.current) stopListening();
						return;
					}
					if (event.kind === "finalized" && (event.sessionId !== sessionKey || assistantTurnOf(rootRef.current) !== event.turn)) return;
					tryStartAutoRead("wait");
				});
			}, [
				props.sessionId,
				stopListening,
				tryStartAutoRead
			]);
			(0, react.useEffect)(() => {
				if (scope === void 0 || scope === "draft") return;
				tryStartAutoRead("mount");
			}, [scope, tryStartAutoRead]);
			const busy = phase !== "idle";
			const label = phase === "idle" ? t("listenMessage") : t("stopListening");
			if (scope === void 0 || scope === "draft") return null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				ref: rootRef,
				className: "vc-listenAction",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("style", { children: CLIENT_CSS }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "vc-trigger",
						"aria-label": label,
						title: label,
						"data-action-ongoing": busy ? "true" : void 0,
						"aria-busy": phase === "synthesizing" || void 0,
						onClick: () => {
							if (busy) stopListening();
							else listen();
						},
						children: phase === "synthesizing" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "vc-spinner",
							"aria-hidden": "true"
						}) : phase === "playing" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StopIcon, { size: 12 }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SpeakerIcon, { size: 16 })
					}),
					notice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "vc-listenNotice",
						role: "status",
						children: [t(notice.key), notice.action === "settings" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [" ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "vc-linkAction",
							onClick: () => {
								try {
									props.openSettings?.();
								} catch {}
							},
							children: t("openSettings")
						})] })]
					})
				]
			});
		}
		//#endregion
		//#region src/client/diagnostic.ts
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
		function backendLabel$1(backend) {
			return backend.deviceName === "" ? backend.label : `${backend.label} (${backend.deviceName})`;
		}
		function managerLine(status, t) {
			const manager = status.manager;
			const none = t("settings.diagnosticNone");
			const path = manager.path === void 0 || manager.path === "" ? none : manager.path;
			if (manager.reason === "no-catalog") return t("settings.diagnosticManagerNoCatalog");
			if (manager.state === "ready") {
				if (manager.kind === "native") return t("settings.diagnosticManagerNativeReady", { path });
				if (manager.kind === "python") return t("settings.diagnosticManagerPythonReady", {
					path,
					python: manager.pythonPath === void 0 || manager.pythonPath === "" ? none : manager.pythonPath,
					version: manager.pythonVersion === void 0 || manager.pythonVersion === "" ? none : manager.pythonVersion
				});
				return t("settings.diagnosticManagerReady");
			}
			if (manager.reason === "python-missing") return t("settings.diagnosticManagerPythonMissing", { path });
			if (manager.kind === "native" && manager.path !== void 0 && manager.path !== "") return t("settings.diagnosticManagerNativeMissing", { path });
			if (manager.kind === "python" && manager.path !== void 0 && manager.path !== "") return t("settings.diagnosticManagerScriptMissing", { path });
			return t("settings.diagnosticManagerUnavailable");
		}
		function setupIssueText(status, t) {
			switch (status.setupIssue) {
				case "cli":
					if (status.cli.state === "missing") return t("settings.cliMissing");
					if (status.cli.state === "error") return t("settings.cliError");
					return t("settings.cliNotConfigured");
				case "catalog": return t("settings.catalogMissing");
				case "model": return status.settings.model !== "" && status.models.length > 0 && status.modelId === "" ? t("settings.diagnosticIssueModelMissing") : t("settings.diagnosticIssueModelNone");
				case "backend": return t("settings.backendUnavailable");
				default: return t("settings.diagnosticIssueNone");
			}
		}
		/** Build the one-block diagnostic from a fetched status. Pure: no I/O, no new probes. */
		function buildDiagnosticReport(status, t) {
			const none = t("settings.diagnosticNone");
			const lines = [
				t("settings.diagnosticHeading"),
				t("settings.diagnosticPlugin", { version: status.pluginVersion !== "" ? status.pluginVersion : PLUGIN_VERSION }),
				t("settings.diagnosticCliPath", { value: status.settings.cliPath !== "" ? status.settings.cliPath : none })
			];
			if (status.cli.state === "ready") lines.push(t("settings.cliFound", { version: status.cli.version ?? "" }));
			else if (status.cli.state === "missing") lines.push(t("settings.cliMissing"));
			else if (status.cli.state === "error") lines.push(status.cli.error === void 0 ? t("settings.cliError") : `${t("settings.cliError")} (${status.cli.error})`);
			else lines.push(t("settings.cliNotConfigured"));
			if (status.detectedCli !== void 0) lines.push(t("settings.diagnosticCliDetected", {
				path: status.detectedCli.path,
				version: status.detectedCli.version
			}));
			const backends = status.backends.map(backendLabel$1).join(", ");
			lines.push(t("settings.diagnosticBackends", { value: backends === "" ? none : backends }));
			lines.push(t("settings.diagnosticActiveBackend", { value: status.activeBackend === null ? none : backendLabel$1(status.activeBackend) }));
			lines.push(t("settings.diagnosticCatalog", { value: status.catalog.state === "ready" ? t("settings.diagnosticFound") : t("settings.diagnosticNotFound") }));
			lines.push(t("settings.diagnosticModels", {
				installed: status.models.length,
				downloadable: status.downloads.length
			}));
			if (status.modelId === "") lines.push(t("settings.diagnosticModel", { value: none }));
			else {
				const label = status.models.find((model) => model.id === status.modelId)?.label ?? status.modelId;
				lines.push(status.autoModel ? t("settings.diagnosticModelAuto", { model: label }) : t("settings.diagnosticModelNamed", { model: label }));
			}
			if (status.modelsRootResolved === "") lines.push(t("settings.diagnosticModelsFolder", { value: none }));
			else if (status.settings.modelsRoot === "") lines.push(t("settings.diagnosticModelsFolderDefault", { value: status.modelsRootResolved }));
			else lines.push(t("settings.diagnosticModelsFolder", { value: status.modelsRootResolved }));
			const serverKey = {
				off: "settings.diagnosticServerOff",
				stopped: "settings.diagnosticServerStopped",
				starting: "settings.diagnosticServerStarting",
				ready: "settings.diagnosticServerReady",
				failed: "settings.diagnosticServerFailed"
			}[status.server.state];
			lines.push(t("settings.diagnosticServer", { value: t(serverKey) }));
			const silenceSeconds = normalizeSilenceStopSeconds(status.silenceStopSeconds);
			const silenceKey = silenceSeconds === 0 ? "settings.silenceStopOff" : silenceSeconds === 1 ? "settings.silenceStop1Second" : `settings.silenceStop${silenceSeconds}Seconds`;
			lines.push(t("settings.diagnosticSilenceStop", { value: t(silenceKey) }));
			if (status.vadModelId === "") lines.push(t("settings.diagnosticVadModel", { value: none }));
			else {
				const vadLabel = status.vadDownloads.find((model) => model.id === status.vadModelId)?.label ?? status.vadModelId;
				lines.push(t("settings.diagnosticVadModel", { value: vadLabel }));
			}
			lines.push(t("settings.diagnosticTtsModels", {
				installed: status.ttsModels.length,
				downloadable: status.ttsDownloads.length
			}));
			if (status.ttsModelId === "") lines.push(t("settings.diagnosticTtsModel", { value: none }));
			else {
				const ttsLabel = status.ttsModels.find((model) => model.id === status.ttsModelId)?.label ?? status.ttsModelId;
				lines.push(status.ttsAutoModel ? t("settings.diagnosticTtsModelAuto", { model: ttsLabel }) : t("settings.diagnosticTtsModelNamed", { model: ttsLabel }));
			}
			lines.push(t("settings.diagnosticAutoReadAfterInsert", { value: t(normalizeAutoReadAfterInsert(status.settings.autoReadAfterInsert) === "on" ? "settings.persistentServerOn" : "settings.persistentServerOff") }));
			lines.push(t("settings.diagnosticAutoReadAssistantReplies", { value: t(normalizeAutoReadAssistantReplies(status.settings.autoReadAssistantReplies) === "on" ? "settings.persistentServerOn" : "settings.persistentServerOff") }));
			lines.push(t("settings.diagnosticReadingScope", { value: t({
				both: "settings.readingScopeBoth",
				draft: "settings.readingScopeDraft",
				assistant: "settings.readingScopeAssistant"
			}[normalizeReadAloudScope(status.settings.readAloudScope)]) }));
			lines.push(managerLine(status, t));
			lines.push(t("settings.diagnosticSetupIssue", { value: setupIssueText(status, t) }));
			return lines.join("\n");
		}
		//#endregion
		//#region src/client/install-guidance.ts
		/**
		* Classify an operating system from a `navigator.platform`-like string,
		* falling back to the user agent. `darwin` is checked first because it
		* contains the substring `win`.
		*/
		function detectClientOs(platform, userAgent) {
			const classify = (value) => {
				const normalized = value.toLowerCase();
				if (normalized.includes("darwin")) return "macos";
				if (normalized.includes("win")) return "windows";
				if (normalized.includes("mac") || normalized.includes("iphone") || normalized.includes("ipad") || normalized.includes("ipod")) return "macos";
				if (normalized.includes("linux") || normalized.includes("android") || normalized.includes("cros")) return "linux";
			};
			return classify(platform) ?? classify(userAgent) ?? "unknown";
		}
		/**
		* Detect the OS of the machine running this page. In the usual local setup
		* that is also the machine DSH and the opened session run on; the prompts
		* still ask the agent to confirm the OS before installing anything.
		*/
		function clientOsFromNavigator(nav) {
			const source = nav ?? (typeof navigator !== "undefined" ? navigator : void 0);
			if (source === void 0) return "unknown";
			const like = source;
			return detectClientOs(like.userAgentData?.platform ?? like.platform ?? "", like.userAgent ?? "");
		}
		const AUDIO_CPP_LATEST_RELEASE_URL$1 = "https://github.com/0xShug0/audio.cpp/releases/latest";
		/** Shared supervised-work framing every guided prompt opens with. */
		function supervisedIntro(what) {
			return [
				`Help me install ${what} on this computer.`,
				"",
				"Please work step by step:",
				"- Explain each step in plain language, in my language.",
				"- First check your access level: installing software needs a session with full access (danger-full-access). A restricted session cannot write outside this workspace or run system installers and would get stuck — if you do not have full access, stop before starting and tell me to reopen this in a new full-access session instead of working around the restriction.",
				"- Ask me to confirm before you run anything that installs software, needs administrator rights, or changes system settings. My sending this message is not yet that confirmation.",
				"- Use only the official sources named below; do not download installers or binaries from anywhere else."
			];
		}
		function pythonPromptForOs(os) {
			const lines = [];
			if (os === "windows") lines.push("1. First check what already works: run `py --version`, `python --version` and `python3 --version`. If one of them prints a Python 3.x version, tell me Python is already usable and stop — do not install anything. (A `python3` that only opens the Microsoft Store does not count.)", "2. If none works, install Python 3.13 from an official source: either run `winget install --id Python.Python.3.13 -e`, or use the official installer from https://www.python.org/downloads/.", "3. If you use the python.org installer, make sure \"Add python.exe to PATH\" is ticked (and the py launcher is installed), so Voice CLI can find Python by name.", "4. Verify: open a fresh terminal and run `py --version` and `python --version` — both should print a Python 3.x version. If the new PATH is not picked up yet, tell me a new terminal (and possibly a DSH restart) is needed.");
			else if (os === "macos") lines.push("1. First check what already works: run `python3 --version`. If it prints a Python 3.x version, tell me Python is already usable and stop — do not install anything.", "2. If none works, install Python 3 from an official source: run `brew install python` if Homebrew is available, otherwise use the official macOS installer from https://www.python.org/downloads/. If macOS offers to install the Command Line Tools, accept that first.", "3. Verify in a fresh terminal: `python3 --version` prints a Python 3.x version (for Homebrew, also `python3` from the Homebrew prefix).");
			else if (os === "linux") lines.push("1. First check what already works: run `python3 --version`. If it prints a Python 3.x version, tell me Python is already usable and stop — do not install anything.", "2. If none works, install your distribution's Python 3 package: on Debian/Ubuntu `sudo apt install python3`, on Fedora `sudo dnf install python3`, on Arch `sudo pacman -S python`. Tell me which one applies to this machine and confirm with me before the sudo command.", "3. Verify in a fresh terminal: `python3 --version` prints a Python 3.x version.");
			else lines.push("1. First confirm the operating system and shell of this machine, then check what already works (`python3 --version`, and on Windows also `py --version` and `python --version`). If a Python 3.x version answers, tell me Python is already usable and stop.", "2. If none works, use the official route for this OS: Windows — `winget install --id Python.Python.3.13 -e` or the installer from https://www.python.org/downloads/ with \"Add python.exe to PATH\" ticked; macOS — `brew install python` or the installer from https://www.python.org/downloads/; Linux — the distribution's Python 3 package (`sudo apt install python3` on Debian/Ubuntu, `sudo dnf install python3` on Fedora, `sudo pacman -S python` on Arch).", "3. Verify in a fresh terminal that `python3 --version` (and `py --version` on Windows) prints a Python 3.x version.");
			lines.push("", "When Python 3 answers --version, finish by telling me to go back to the Voice CLI plugin settings page in DSH: model downloads there find Python automatically. If they still do not, the settings page has an Advanced field \"Python for downloads\" where the full path to the python executable can be entered.", "Do not change the Voice CLI plugin configuration yourself; I will do that in the settings page.");
			return lines;
		}
		function audioCppPromptForOs(os) {
			const lines = [];
			lines.push("Voice CLI (a DSH plugin) needs the audio.cpp program, `audiocpp_cli`, to transcribe speech locally.", "");
			if (os === "windows") lines.push("1. Confirm this is Windows x64, and ask me whether I want the simplest CPU build or CUDA support for an NVIDIA GPU.", `2. Download only from the official latest release: ${AUDIO_CPP_LATEST_RELEASE_URL$1}. Choose the asset named like \`audio-v…-bin-windows-x64-cpu-portable.zip\` for CPU. For CUDA, download both \`audio-v…-bin-windows-x64-cuda12.4.zip\` and \`audio-v…-cudart-windows-x64-cuda12.4.zip\`. Skip every asset with \`lib\` in its name: those are developer libraries, not the program.`, "3. Ask me where to unpack the archive (suggest a new folder in my home folder, for example `audio.cpp` beside my user profile). Unpack the whole archive and keep its folders beside the program — `model_specs` and the other folders must stay next to `audiocpp_cli.exe`. For CUDA, unpack both archives into the same folder.", "4. Verify: run the unpacked `audiocpp_cli.exe --version` and show me it prints a version.");
			else if (os === "macos") lines.push("1. Confirm whether this Mac is Apple silicon or Intel.", `2. Download only from the official latest release: ${AUDIO_CPP_LATEST_RELEASE_URL$1}. Choose \`audio-v…-bin-macos-arm64-metal.tar.gz\` for Apple silicon or \`audio-v…-bin-macos-x64-cpu.tar.gz\` for Intel. Skip every asset with \`lib\` in its name: those are developer libraries, not the program. (Homebrew users can instead run \`brew install audio-cpp\`; Voice CLI resolves that install too — only do this if I already use Homebrew.)`, "3. Ask me where to unpack the archive (suggest a new folder in my home folder). Extract it keeping its folders beside the program — `model_specs` and the other folders must stay next to `audiocpp_cli`. If macOS blocks the program as unidentified, tell me; do not silently strip quarantine attributes.", "4. Verify: run the unpacked `audiocpp_cli --version` and show me it prints a version.");
			else if (os === "linux") lines.push("1. Confirm this is Linux x64.", `2. Download only from the official latest release: ${AUDIO_CPP_LATEST_RELEASE_URL$1}. Choose the asset named like \`audio-v…-bin-ubuntu-x64-cpu-portable.tar.gz\`. Skip every asset with \`lib\` in its name: those are developer libraries, not the program.`, "3. Ask me where to unpack the archive (suggest a new folder in my home folder). Extract it keeping its folders beside the program — `model_specs` and the other folders must stay next to `audiocpp_cli`. Make `audiocpp_cli` executable (`chmod +x`) only if it is not already.", "4. Verify: run the unpacked `audiocpp_cli --version` and show me it prints a version.");
			else lines.push("1. First confirm the operating system and CPU architecture of this machine.", `2. Download only from the official latest release: ${AUDIO_CPP_LATEST_RELEASE_URL$1}. Pick the asset matching this OS: Windows x64 — \`audio-v…-bin-windows-x64-cpu-portable.zip\` (for CUDA also \`audio-v…-cudart-windows-x64-cuda12.4.zip\` into the same folder; ask me first whether I want CUDA); macOS Apple silicon — \`audio-v…-bin-macos-arm64-metal.tar.gz\`; macOS Intel — \`audio-v…-bin-macos-x64-cpu.tar.gz\`; Linux x64 — \`audio-v…-bin-ubuntu-x64-cpu-portable.tar.gz\`. Skip every asset with \`lib\` in its name: those are developer libraries, not the program.`, "3. Ask me where to unpack the archive (suggest a new folder in my home folder). Extract it keeping its folders beside the program — `model_specs` and the other folders must stay next to `audiocpp_cli` (`.exe` on Windows).", "4. Verify: run the unpacked `audiocpp_cli --version` (`.exe` on Windows) and show me it prints a version.");
			lines.push("", "When the version check passes, finish by giving me the full path of the program file (`audiocpp_cli.exe` on Windows, `audiocpp_cli` otherwise) and telling me to paste it into the Voice CLI plugin settings page in DSH, in the \"audio.cpp program\" field — or to use \"Choose program…\" there. If the folder holding the program is on the PATH, \"Detect automatically\" in the settings finds it on its own. (On macOS and Linux the settings also look in the usual program folders such as `~/.local/bin`.)", "Do not change the Voice CLI plugin configuration yourself, and do not edit its settings files; I will enter the path in the settings page myself.");
			return lines;
		}
		/**
		* Build the supervised-install prompt for one missing prerequisite and OS.
		* Unknown-OS prompts tell the agent to confirm the OS first and cover every
		* official route, so the same text is safe wherever it is pasted.
		*/
		function buildGuidedInstallPrompt(topic, os) {
			const what = topic === "python" ? "Python 3, which the Voice CLI plugin in DSH needs to download speech models" : "audio.cpp, which the Voice CLI plugin in DSH needs for local speech recognition";
			const body = topic === "python" ? pythonPromptForOs(os) : audioCppPromptForOs(os);
			return [
				...supervisedIntro(what),
				"",
				...body
			].join("\n");
		}
		//#endregion
		//#region src/client/model-selection.ts
		/** Group installed models by family, preserving the catalog order. */
		function groupModelsByFamily(models) {
			const groups = /* @__PURE__ */ new Map();
			for (const model of models) {
				let group = groups.get(model.family);
				if (group === void 0) {
					group = {
						family: model.family,
						familyName: model.familyName,
						models: []
					};
					groups.set(model.family, group);
				}
				group.models.push(model);
			}
			return [...groups.values()];
		}
		/**
		* Select value for a model picker: the explicitly chosen model when it is
		* installed, otherwise '' (the "Automatic" entry, whose resolution the Host
		* status already reports through the effective id).
		*/
		function modelSelectValue(chosenId, models) {
			return models.some((model) => model.id === chosenId) ? chosenId : "";
		}
		/** The model a choice resolves to: the explicit pick, or the automatic pick. */
		function resolvedModel(models, chosenId, effectiveId, automatic) {
			if (chosenId !== "") return models.find((model) => model.id === chosenId);
			return automatic ? models.find((model) => model.id === effectiveId) : void 0;
		}
		/**
		* Save patch for choosing a speech-recognition model. A stored dictation
		* language the newly resolved model cannot accept falls back to automatic,
		* exactly as on the settings page.
		*/
		function speechModelPatch(status, modelId, language = status.settings.language) {
			const patch = { model: modelId };
			const next = resolvedModel(status.models, modelId, status.modelId, status.autoModel);
			const languages = next?.acceptsLanguage ? next.languages : [];
			if (language !== "auto" && !languages.includes(language)) patch.language = "auto";
			return patch;
		}
		/**
		* Save patch for choosing a reading voice. Stored built-in voice or reading
		* language values the newly resolved model does not declare fall back to the
		* model's own defaults, exactly as on the settings page.
		*/
		function readingVoicePatch(status, ttsModelId, voice = status.settings.ttsVoice, language = status.settings.ttsLanguage) {
			const patch = { ttsModel: ttsModelId };
			const next = resolvedModel(status.ttsModels, ttsModelId, status.ttsModelId, status.ttsAutoModel);
			if (voice !== "" && !(next?.voices.includes(voice) ?? false)) patch.ttsVoice = "";
			if (language !== "auto" && language !== "" && (next?.languages.length ?? 0) > 0 && !(next?.languages.includes(language) ?? false)) patch.ttsLanguage = "auto";
			return patch;
		}
		//#endregion
		//#region src/client/links.ts
		/** Stable official download entry points shown in the plugin settings. */
		/** GitHub resolves this link to the newest published audio.cpp release. */
		const AUDIO_CPP_LATEST_RELEASE_URL = "https://github.com/0xShug0/audio.cpp/releases/latest";
		/** The audio.cpp repository and its creator, credited in the settings page. */
		const AUDIO_CPP_REPO_URL = "https://github.com/0xShug0/audio.cpp";
		const AUDIO_CPP_CREATOR_NAME = "0xShug0";
		const AUDIO_CPP_CREATOR_AVATAR_URL = "https://github.com/0xShug0.png?size=48";
		/** This plugin's own repository, linked from the star invitation in settings. */
		const VOICE_CLI_REPO_URL = "https://github.com/EiffelBS/dsh-plugin-voice-cli";
		//#endregion
		//#region src/client/ProgramPicker.tsx
		/** In-app chooser for selecting the audio.cpp executable file. */
		function activeRootPath(listing) {
			const lower = listing.path.toLowerCase();
			return listing.roots.find((root) => lower.startsWith(root.path.toLowerCase()))?.path ?? listing.roots[0]?.path ?? "";
		}
		/**
		* Modal folder-and-file browser for the audio.cpp CLI. Only folders and
		* executable candidates are listed; the executable itself is selected here
		* instead of asking the operator to pick its containing folder.
		* @param props - translator, initial program path, and pick/close callbacks.
		* @returns a document-body portalled modal dialog.
		*/
		function ProgramPicker({ t, initialPath = "", onPick, onClose }) {
			const [listing, setListing] = (0, react.useState)(null);
			const [pathInput, setPathInput] = (0, react.useState)(initialPath);
			const [selected, setSelected] = (0, react.useState)(null);
			const [loading, setLoading] = (0, react.useState)(true);
			const [error, setError] = (0, react.useState)(false);
			const dialog = (0, react.useRef)(null);
			const requestId = (0, react.useRef)(0);
			const titleId = (0, react.useId)();
			const load = (0, react.useCallback)(async (requested) => {
				const id = ++requestId.current;
				setLoading(true);
				setError(false);
				try {
					const next = await listPickerFiles(requested);
					if (id !== requestId.current) return;
					setListing(next);
					setPathInput(next.path);
					setSelected(null);
				} catch {
					if (id === requestId.current) setError(true);
				} finally {
					if (id === requestId.current) setLoading(false);
				}
			}, []);
			(0, react.useEffect)(() => {
				const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
				load(initialPath);
				dialog.current?.focus();
				return () => {
					previous?.focus();
				};
			}, [initialPath, load]);
			(0, react.useEffect)(() => {
				const onKeyDown = (event) => {
					if (event.key === "Escape") {
						event.preventDefault();
						event.stopPropagation();
						onClose();
						return;
					}
					if (event.key !== "Tab") return;
					const root = dialog.current;
					if (root === null) return;
					const focusable = [...root.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled)")].filter((element) => element.getClientRects().length > 0);
					if (focusable.length === 0) {
						event.preventDefault();
						root.focus();
						return;
					}
					const first = focusable[0];
					const last = focusable[focusable.length - 1];
					const active = document.activeElement;
					if (event.shiftKey) {
						if (active === first || !root.contains(active)) {
							event.preventDefault();
							last.focus();
						}
					} else if (active === last || !root.contains(active)) {
						event.preventDefault();
						first.focus();
					}
				};
				document.addEventListener("keydown", onKeyDown, true);
				return () => {
					document.removeEventListener("keydown", onKeyDown, true);
				};
			}, [onClose]);
			const submitPath = () => {
				const value = pathInput.trim();
				if (value !== "" && !loading) load(value);
			};
			const activeRoot = listing === null ? "" : activeRootPath(listing);
			const canChoose = selected !== null && !loading;
			const showEmpty = listing !== null && listing.entries.length === 0;
			return (0, react_dom.createPortal)(/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "vc-pickerOverlay",
				onMouseDown: (event) => {
					if (event.target === event.currentTarget) onClose();
				},
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					ref: dialog,
					className: "vc-pickerDialog",
					role: "dialog",
					"aria-modal": "true",
					"aria-labelledby": titleId,
					tabIndex: -1,
					"data-shortcut-modal": "voice-cli-program-picker",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-pickerHeader",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								id: titleId,
								className: "vc-pickerTitle",
								children: t("filePicker.title")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "vc-iconButton",
								"aria-label": t("dismiss"),
								title: t("dismiss"),
								onClick: onClose,
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CloseIcon, { size: 14 })
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-pickerPathRow",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "vc-input",
									type: "text",
									value: pathInput,
									"aria-label": t("filePicker.pathLabel"),
									title: t("filePicker.pathLabel"),
									onChange: (event) => setPathInput(event.target.value),
									onKeyDown: (event) => {
										if (event.key === "Enter") {
											event.preventDefault();
											submitPath();
										}
									},
									disabled: loading && listing === null,
									spellCheck: false,
									autoComplete: "off"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "vc-iconButton",
									"aria-label": t("filePicker.up"),
									title: t("filePicker.up"),
									onClick: () => {
										if (listing?.parent) load(listing.parent);
									},
									disabled: loading || !listing?.parent,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "vc-arrowGlyph",
										"aria-hidden": "true",
										children: "↑"
									})
								}),
								listing !== null && listing.roots.length > 1 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
									className: "vc-select vc-pickerDrive",
									"aria-label": t("filePicker.drive"),
									value: activeRoot,
									onChange: (event) => {
										load(event.target.value);
									},
									disabled: loading,
									children: listing.roots.map((root) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
										value: root.path,
										children: root.name
									}, root.path))
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-pickerScroll",
							children: [
								loading && listing === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-pickerEmpty",
									role: "status",
									children: t("filePicker.loading")
								}),
								error && listing === null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-pickerEmpty",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										className: "vc-errorText",
										role: "alert",
										children: t("filePicker.loadError")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-secondary",
										onClick: () => {
											load(pathInput);
										},
										children: t("settings.retry")
									})]
								}),
								showEmpty && !error && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-pickerEmpty",
									children: loading ? t("filePicker.loading") : t("filePicker.empty")
								}),
								listing !== null && listing.entries.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
									className: "vc-fileList",
									children: listing.entries.map((entry) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										type: "button",
										className: "vc-fileRow",
										"data-kind": entry.kind,
										"aria-pressed": entry.kind === "file" ? selected?.path === entry.path : void 0,
										onClick: () => {
											if (entry.kind === "directory") load(entry.path);
											else setSelected(entry);
										},
										onDoubleClick: () => {
											if (entry.kind === "file") onPick(entry.path);
										},
										disabled: loading,
										children: [entry.kind === "directory" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FolderIcon, { size: 15 }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FileIcon, { size: 15 }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "vc-fileName",
											children: entry.name
										})]
									}) }, entry.path))
								})
							]
						}),
						listing !== null && listing.truncated && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: "vc-help vc-pickerNotice",
							children: t("filePicker.truncated")
						}),
						error && listing !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: "vc-errorText vc-pickerNotice",
							role: "alert",
							children: t("filePicker.loadError")
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-pickerFooter",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "vc-secondary",
								onClick: onClose,
								children: t("cancel")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "vc-primary",
								onClick: () => {
									if (canChoose && selected) onPick(selected.path);
								},
								disabled: !canChoose,
								children: t("filePicker.choose")
							})]
						})
					]
				})
			}), document.body);
		}
		//#endregion
		//#region src/client/SettingsPage.tsx
		/** Bundle configuration page: audio.cpp path, model choice, language, backend, downloads. */
		/** Typing pause after which a text/path field saves without waiting for blur. */
		const TEXT_SAVE_DEBOUNCE_MS = 600;
		/**
		* Human-readable byte size for model footprints and free space: the number
		* a person decides with, shown with its unit. Binary units, one decimal.
		*/
		function formatByteSize(bytes, localeId) {
			if (!Number.isFinite(bytes) || bytes < 0) return "";
			const units = [
				"B",
				"KiB",
				"MiB",
				"GiB",
				"TiB"
			];
			let value = bytes;
			let unit = 0;
			while (value >= 1024 && unit < units.length - 1) {
				value /= 1024;
				unit += 1;
			}
			return `${unit === 0 ? String(Math.round(value)) : new Intl.NumberFormat(localeId, { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`;
		}
		function normalizeClipboardPath(input) {
			const trimmed = input.trim();
			if (trimmed.length >= 2) {
				const first = trimmed[0];
				const last = trimmed[trimmed.length - 1];
				if (first === "\"" && last === "\"" || first === "'" && last === "'") return trimmed.slice(1, -1).trim();
			}
			return trimmed;
		}
		function fallbackTranslate$1(key) {
			return key;
		}
		function normalizeSettings(settings) {
			return {
				cliPath: settings.cliPath.trim(),
				modelsRoot: settings.modelsRoot.trim(),
				model: settings.model.trim(),
				backend: settings.backend.trim() || "auto",
				language: settings.language.trim() || "auto",
				pythonPath: settings.pythonPath.trim(),
				modelManagerPath: settings.modelManagerPath.trim(),
				maxDurationSeconds: String(normalizeMaxDurationSeconds(settings.maxDurationSeconds)),
				persistentServer: normalizePersistentServer(settings.persistentServer),
				idleUnloadMs: String(normalizeIdleUnloadMs(settings.idleUnloadMs)),
				dictationMode: normalizeDictationMode(settings.dictationMode),
				silenceStopSeconds: String(normalizeSilenceStopSeconds(settings.silenceStopSeconds)),
				ttsModel: settings.ttsModel.trim(),
				ttsVoice: settings.ttsVoice.trim(),
				ttsLanguage: settings.ttsLanguage.trim() || "auto",
				autoReadAfterInsert: normalizeAutoReadAfterInsert(settings.autoReadAfterInsert),
				autoReadAssistantReplies: normalizeAutoReadAssistantReplies(settings.autoReadAssistantReplies),
				readAloudScope: normalizeReadAloudScope(settings.readAloudScope)
			};
		}
		function initialDraft(status) {
			let draft = status.settings;
			if (draft.model !== "" && status.models.length > 0 && status.modelId === "") draft = {
				...draft,
				model: ""
			};
			if (draft.ttsModel !== "" && status.ttsModels.length > 0 && status.ttsModelId === "") draft = {
				...draft,
				ttsModel: ""
			};
			const draftTtsModel = draft.ttsModel !== "" ? status.ttsModels.find((model) => model.id === draft.ttsModel) : status.ttsModels.find((model) => model.id === status.ttsModelId);
			if (draftTtsModel === void 0) {
				if (draft.ttsVoice !== "") draft = {
					...draft,
					ttsVoice: ""
				};
			} else {
				if (draft.ttsVoice !== "" && !draftTtsModel.voices.includes(draft.ttsVoice)) draft = {
					...draft,
					ttsVoice: ""
				};
				if (draft.ttsLanguage !== "auto" && draft.ttsLanguage !== "" && draftTtsModel.languages.length > 0 && !draftTtsModel.languages.includes(draft.ttsLanguage)) draft = {
					...draft,
					ttsLanguage: "auto"
				};
			}
			if (draft.cliPath === "" && status.detectedCli !== void 0) draft = {
				...draft,
				cliPath: status.detectedCli.path
			};
			return draft;
		}
		function managerUnavailableKey(reason) {
			switch (reason) {
				case "python-missing": return "settings.downloadUnavailablePython";
				case "no-catalog": return "settings.downloadUnavailableCatalog";
				default: return "settings.downloadUnavailableManager";
			}
		}
		function backendLabel(backend) {
			return backend.deviceName === "" ? backend.label : `${backend.label} (${backend.deviceName})`;
		}
		/** Value fingerprint of the status a diagnostic snapshot was copied from. */
		function diagnosticStatusFingerprint(status) {
			return JSON.stringify([
				status.pluginVersion,
				status.ready,
				status.setupIssue,
				status.cli.state,
				status.catalog.state,
				status.modelId,
				status.models.length,
				status.downloads.length,
				status.ttsModelId,
				status.ttsModels.length,
				status.ttsDownloads.length,
				status.manager.state,
				status.manager.reason ?? "",
				status.settings.cliPath,
				status.modelsRootResolved
			]);
		}
		function languageLabel(code, localeId) {
			const normalized = code.replace(/_/g, "-");
			try {
				const raw = new Intl.DisplayNames([localeId], {
					type: "language",
					fallback: "code"
				}).of(normalized);
				if (raw !== void 0 && raw !== "" && raw.toLowerCase() !== normalized.toLowerCase()) return `${raw.charAt(0).toLocaleUpperCase(localeId) + raw.slice(1)} (${code})`;
			} catch {}
			return code.toUpperCase();
		}
		/** Render the plugin's own settings card in the Plugins page bundle detail view. */
		function SettingsPage(props) {
			const t = typeof props.t === "function" ? props.t : fallbackTranslate$1;
			const view = props.view ?? "page";
			const [status, setStatus] = (0, react.useState)(null);
			const [draft, setDraft] = (0, react.useState)(null);
			const [loadState, setLoadState] = (0, react.useState)("loading");
			const [saving, setSaving] = (0, react.useState)(false);
			const [saveNotice, setSaveNotice] = (0, react.useState)(null);
			const [shortcutOpenFailed, setShortcutOpenFailed] = (0, react.useState)(false);
			const [pathNotice, setPathNotice] = (0, react.useState)(null);
			const [detectBusy, setDetectBusy] = (0, react.useState)(false);
			const [detectNotice, setDetectNotice] = (0, react.useState)(null);
			const [programPickerOpen, setProgramPickerOpen] = (0, react.useState)(false);
			const [programPickerBusy, setProgramPickerBusy] = (0, react.useState)(false);
			const [browseTarget, setBrowseTarget] = (0, react.useState)(null);
			const [downloadId, setDownloadId] = (0, react.useState)("");
			const [ttsDownloadId, setTtsDownloadId] = (0, react.useState)("");
			const [downloadBusy, setDownloadBusy] = (0, react.useState)(false);
			const [downloadNotice, setDownloadNotice] = (0, react.useState)(null);
			const [removeConfirmId, setRemoveConfirmId] = (0, react.useState)("");
			const [removeBusyId, setRemoveBusyId] = (0, react.useState)("");
			const [removeNotice, setRemoveNotice] = (0, react.useState)(null);
			const [diagnosticText, setDiagnosticText] = (0, react.useState)("");
			const [diagnosticNotice, setDiagnosticNotice] = (0, react.useState)(null);
			const [diagnosticFingerprint, setDiagnosticFingerprint] = (0, react.useState)("");
			const [guidedNotice, setGuidedNotice] = (0, react.useState)(null);
			const [guidedFallback, setGuidedFallback] = (0, react.useState)(null);
			const diagnosticSectionRef = (0, react.useRef)(null);
			const diagnosticCopyRef = (0, react.useRef)(null);
			const statusRef = (0, react.useRef)(null);
			const draftRef = (0, react.useRef)(null);
			const saveTimerRef = (0, react.useRef)(null);
			const saveRunningRef = (0, react.useRef)(false);
			const downloadRunningRef = (0, react.useRef)(false);
			const unmountedRef = (0, react.useRef)(false);
			const initialSyncDoneRef = (0, react.useRef)(false);
			const previousDownloadState = (0, react.useRef)("idle");
			const vadDownloadRef = (0, react.useRef)("");
			const ttsDownloadRef = (0, react.useRef)("");
			const baseId = (0, react.useId)();
			const localeId = (() => {
				try {
					const value = props.getLocaleId?.();
					return typeof value === "string" && value !== "" ? value : "en";
				} catch {
					return "en";
				}
			})();
			const refresh = (0, react.useCallback)(async (force, preserveDraft, signal) => {
				try {
					const next = await fetchStatus(force, signal);
					statusRef.current = next;
					downloadRunningRef.current = next.download.state === "running";
					setStatus(next);
					setLoadState("ready");
					if (!preserveDraft) setDetectNotice(null);
					const nextDraft = preserveDraft && draftRef.current !== null ? draftRef.current : initialDraft(next);
					draftRef.current = nextDraft;
					setDraft(nextDraft);
					setDownloadId((previous) => next.downloads.some((option) => option.id === previous) ? previous : next.downloads[0]?.id ?? "");
					setTtsDownloadId((previous) => next.ttsDownloads.some((option) => option.id === previous) ? previous : next.ttsDownloads[0]?.id ?? "");
					return next;
				} catch (error) {
					if (typeof error === "object" && error !== null && error.name === "AbortError") return void 0;
					if (!preserveDraft) setLoadState("error");
					return;
				}
			}, []);
			/**
			* Replace the draft everywhere at once: the ref is what the save loop and
			* the dependent-reset patches read synchronously, the state re-renders.
			*/
			const applyDraft = (0, react.useCallback)((next) => {
				draftRef.current = next;
				setDraft(next);
			}, []);
			const clearSaveTimer = (0, react.useCallback)(() => {
				if (saveTimerRef.current !== null) {
					window.clearTimeout(saveTimerRef.current);
					saveTimerRef.current = null;
				}
			}, []);
			/**
			* The one save pipeline. Every change — selector picks, typed paths after
			* their debounce, blur flushes, programmatic picks — lands here with the
			* full normalized draft, and only the keys that differ from the last
			* saved Host status travel as the patch (the same diff the old manual
			* Save sent, dependent resets included via updateField). Saves are
			* serialized: while one is in flight, further edits only move the draft,
			* and the loop picks them up as the next patch. A successful save reads
			* the fresh Host status back, exactly as the manual Save did, so every
			* action that depends on saved settings sees current values. A failed
			* save restores the previously saved values for the keys it carried
			* (unless the user already changed them again) and shows the error:
			* the page never claims a value is saved when it is not.
			*/
			const runSaveLoop = (0, react.useCallback)(async () => {
				if (saveRunningRef.current) return;
				saveRunningRef.current = true;
				setSaving(true);
				try {
					for (;;) {
						if (unmountedRef.current) return;
						const status = statusRef.current;
						const draft = draftRef.current;
						if (status === null || draft === null || !status.editable) return;
						if (downloadRunningRef.current) return;
						const normalized = normalizeSettings(draft);
						const patch = {};
						for (const key of SETTINGS_KEYS) if (normalized[key] !== status.settings[key]) patch[key] = normalized[key];
						if (Object.keys(patch).length === 0) return;
						const attemptedRaw = draft;
						setSaveNotice(null);
						try {
							await saveSettings(patch);
						} catch (error) {
							if (unmountedRef.current) return;
							if (failureCode(error) === "download-busy") return;
							const current = draftRef.current;
							if (current !== null) {
								const restored = { ...current };
								for (const key of Object.keys(patch)) if (current[key] === attemptedRaw[key] || current[key] === normalized[key]) restored[key] = status.settings[key];
								applyDraft(restored);
							}
							setSaveNotice({
								tone: "error",
								key: "settings.saveFailed"
							});
							return;
						}
						if (unmountedRef.current) return;
						const next = await refresh(true, true);
						if (unmountedRef.current) return;
						const current = draftRef.current;
						if (current !== null) {
							const savedValues = next !== void 0 ? next.settings : {
								...status.settings,
								...patch
							};
							const reconciled = { ...current };
							for (const key of SETTINGS_KEYS) if (current[key] === attemptedRaw[key] || current[key] === normalized[key]) reconciled[key] = savedValues[key];
							if (next === void 0) {
								const baseline = {
									...status,
									settings: {
										...status.settings,
										...patch
									}
								};
								statusRef.current = baseline;
								setStatus(baseline);
							}
							applyDraft(reconciled);
						}
						setSaveNotice({
							tone: "ok",
							key: "settings.saved"
						});
						if (saveTimerRef.current !== null) return;
					}
				} finally {
					saveRunningRef.current = false;
					if (!unmountedRef.current) setSaving(false);
				}
			}, [applyDraft, refresh]);
			/** Save pending changes now (selectors already saved stay saved). */
			const flushSave = (0, react.useCallback)(() => {
				clearSaveTimer();
				if (saveRunningRef.current || unmountedRef.current) return;
				if (downloadRunningRef.current) return;
				runSaveLoop();
			}, [clearSaveTimer, runSaveLoop]);
			/** Save typed text/paths after a short pause, coalescing keystrokes. */
			const scheduleDeferredSave = (0, react.useCallback)(() => {
				clearSaveTimer();
				saveTimerRef.current = window.setTimeout(() => {
					saveTimerRef.current = null;
					flushSave();
				}, TEXT_SAVE_DEBOUNCE_MS);
			}, [clearSaveTimer, flushSave]);
			(0, react.useEffect)(() => () => {
				unmountedRef.current = true;
				if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
			}, []);
			(0, react.useEffect)(() => {
				if (initialSyncDoneRef.current || status === null || draft === null) return;
				initialSyncDoneRef.current = true;
				if (!status.editable) return;
				const normalized = normalizeSettings(draft);
				if (SETTINGS_KEYS.some((key) => normalized[key] !== status.settings[key])) scheduleDeferredSave();
			}, [
				draft,
				scheduleDeferredSave,
				status
			]);
			(0, react.useEffect)(() => {
				const controller = new AbortController();
				refresh(true, false, controller.signal);
				return () => {
					controller.abort();
				};
			}, [refresh]);
			const downloadState = status?.download.state ?? "idle";
			(0, react.useEffect)(() => {
				if (downloadState !== "running") return;
				const timer = window.setInterval(() => {
					refresh(true, true);
				}, 900);
				return () => {
					window.clearInterval(timer);
				};
			}, [downloadState, refresh]);
			(0, react.useEffect)(() => {
				const current = status?.download.state ?? "idle";
				const previous = previousDownloadState.current;
				previousDownloadState.current = current;
				if (previous !== "running") return;
				if (current === "done") {
					const finished = status?.download;
					const packageId = finished?.packageId ?? "";
					const modelLabel = finished?.label ?? packageId;
					if (packageId !== "" && packageId === ttsDownloadRef.current) {
						ttsDownloadRef.current = "";
						vadDownloadRef.current = "";
						const currentDraft = draftRef.current;
						if (currentDraft !== null) applyDraft({
							...currentDraft,
							ttsModel: packageId,
							ttsVoice: ""
						});
						setDownloadNotice({
							tone: "ok",
							key: "settings.ttsDownloadDone",
							model: modelLabel
						});
					} else if (packageId !== "" && packageId === vadDownloadRef.current) {
						vadDownloadRef.current = "";
						ttsDownloadRef.current = "";
						setDownloadNotice({
							tone: "ok",
							key: "settings.silenceStopVadReady",
							model: modelLabel
						});
					} else {
						vadDownloadRef.current = "";
						ttsDownloadRef.current = "";
						const currentDraft = draftRef.current;
						if (packageId !== "" && currentDraft !== null) applyDraft({
							...currentDraft,
							model: packageId
						});
						setDownloadNotice({
							tone: "ok",
							key: "settings.downloadDone",
							model: modelLabel
						});
					}
				} else if (current === "failed") {
					vadDownloadRef.current = "";
					ttsDownloadRef.current = "";
					setDownloadNotice({
						tone: "error",
						key: "settings.downloadFailed"
					});
				} else if (current === "cancelled") {
					vadDownloadRef.current = "";
					ttsDownloadRef.current = "";
					setDownloadNotice({
						tone: "info",
						key: "settings.downloadCancelled"
					});
				}
				flushSave();
			}, [
				applyDraft,
				flushSave,
				status?.download.state
			]);
			const normalizedDraft = (0, react.useMemo)(() => draft === null ? null : normalizeSettings(draft), [draft]);
			const dirty = normalizedDraft !== null && status !== null && SETTINGS_KEYS.some((key) => normalizedDraft[key] !== status.settings[key]);
			const draftModel = (0, react.useMemo)(() => {
				if (status === null || draft === null) return void 0;
				if (draft.model !== "") return status.models.find((model) => model.id === draft.model);
				return status.autoModel ? status.models.find((model) => model.id === status.modelId) : void 0;
			}, [status, draft]);
			const draftTtsModel = (0, react.useMemo)(() => {
				if (status === null || draft === null) return void 0;
				if (draft.ttsModel !== "") return status.ttsModels.find((model) => model.id === draft.ttsModel);
				return status.ttsAutoModel ? status.ttsModels.find((model) => model.id === status.ttsModelId) : void 0;
			}, [status, draft]);
			const ttsModelGroups = (0, react.useMemo)(() => status === null ? [] : groupModelsByFamily(status.ttsModels), [status]);
			const availableLanguages = (0, react.useMemo)(() => {
				if (draftModel === void 0 || !draftModel.acceptsLanguage) return [];
				return draftModel.languages;
			}, [draftModel]);
			const languageOptions = (0, react.useMemo)(() => {
				const options = availableLanguages.map((code) => ({
					code,
					label: languageLabel(code, localeId)
				}));
				options.sort((a, b) => a.label.localeCompare(b.label, localeId));
				return options;
			}, [availableLanguages, localeId]);
			const modelGroups = (0, react.useMemo)(() => status === null ? [] : groupModelsByFamily(status.models), [status]);
			const loadAgain = (0, react.useCallback)(() => {
				setLoadState("loading");
				refresh(true, false);
			}, [refresh]);
			/**
			* Apply one field change to the draft, dependent resets included, then
			* save through the one pipeline: selectors/toggles at once, typed
			* text/paths (`deferred`) after the typing pause or on blur. Complete
			* values from a picker, a paste, or detection save at once too.
			*/
			const updateField = (0, react.useCallback)((key, value, deferred = false) => {
				setSaveNotice(null);
				if (key === "cliPath") setDetectNotice(null);
				const previous = draftRef.current;
				if (previous === null) return;
				const next = {
					...previous,
					[key]: value
				};
				const currentStatus = statusRef.current;
				if (key === "model" && currentStatus !== null) Object.assign(next, speechModelPatch(currentStatus, value, next.language));
				if (key === "ttsModel" && currentStatus !== null) Object.assign(next, readingVoicePatch(currentStatus, value, next.ttsVoice, next.ttsLanguage));
				applyDraft(next);
				if (deferred) scheduleDeferredSave();
				else flushSave();
			}, [
				applyDraft,
				flushSave,
				scheduleDeferredSave
			]);
			const handleSubmit = (0, react.useCallback)((event) => {
				event.preventDefault();
				flushSave();
			}, [flushSave]);
			const startPackageDownload = (0, react.useCallback)(async (packageId) => {
				if (packageId === "" || downloadBusy || status === null) return;
				setDownloadBusy(true);
				setDownloadNotice(null);
				try {
					await startDownload(packageId);
					await refresh(true, true);
				} catch (error) {
					vadDownloadRef.current = "";
					ttsDownloadRef.current = "";
					const code = failureCode(error);
					let key = "settings.downloadFailed";
					let params;
					if (code === "download-busy") key = "settings.downloadAlreadyRunning";
					else if (code === "insufficient-disk-space") {
						const size = (status.downloads.find((candidate) => candidate.id === packageId) ?? status.vadDownloads.find((candidate) => candidate.id === packageId) ?? status.ttsDownloads.find((candidate) => candidate.id === packageId))?.sizeBytes ?? null;
						const free = status.modelsRootFreeBytes;
						if (size !== null && free !== null) {
							key = "settings.downloadInsufficientSpace";
							params = {
								size: formatByteSize(size, localeId),
								free: formatByteSize(free, localeId)
							};
						} else key = "settings.downloadInsufficientSpaceShort";
					} else if (code === "download-unavailable" || code === "catalog-missing" || code === "config-unavailable") key = managerUnavailableKey(status.manager.reason);
					setDownloadNotice({
						tone: "error",
						key,
						...params === void 0 ? {} : { params }
					});
				} finally {
					setDownloadBusy(false);
				}
			}, [
				downloadBusy,
				localeId,
				refresh,
				status
			]);
			const beginDownload = (0, react.useCallback)(async () => {
				if (downloadId === "") return;
				await startPackageDownload(downloadId);
			}, [downloadId, startPackageDownload]);
			const beginVadDownload = (0, react.useCallback)((packageId) => {
				vadDownloadRef.current = packageId;
				startPackageDownload(packageId);
			}, [startPackageDownload]);
			const beginTtsDownload = (0, react.useCallback)(async () => {
				if (ttsDownloadId === "") return;
				ttsDownloadRef.current = ttsDownloadId;
				await startPackageDownload(ttsDownloadId);
			}, [startPackageDownload, ttsDownloadId]);
			const confirmRemove = (0, react.useCallback)(async (model) => {
				if (removeBusyId !== "") return;
				setRemoveBusyId(model.id);
				setRemoveNotice(null);
				try {
					const freed = await removeModel(model.id);
					setRemoveConfirmId("");
					setRemoveNotice(freed > 0 ? {
						tone: "ok",
						key: "settings.modelRemovedFreed",
						model: model.label,
						params: { size: formatByteSize(freed, localeId) }
					} : {
						tone: "ok",
						key: "settings.modelRemoved",
						model: model.label
					});
					await refresh(true, true);
				} catch (error) {
					const code = failureCode(error);
					setRemoveNotice(code === "model-active" ? {
						tone: "error",
						key: "settings.modelActiveCannotRemove"
					} : {
						tone: "error",
						key: "settings.modelRemoveFailed",
						model: model.label
					});
					if (code === "unknown-package") await refresh(true, true);
				} finally {
					setRemoveBusyId("");
				}
			}, [
				localeId,
				refresh,
				removeBusyId
			]);
			const noticeText = (0, react.useCallback)((notice) => {
				const params = {
					...notice.model === void 0 ? {} : { model: notice.model },
					...notice.params ?? {}
				};
				return Object.keys(params).length === 0 ? t(notice.key) : t(notice.key, params);
			}, [t]);
			const stopDownload = (0, react.useCallback)(async () => {
				if (downloadBusy) return;
				setDownloadBusy(true);
				try {
					await cancelDownload();
					await refresh(true, true);
				} catch {
					setDownloadNotice({
						tone: "error",
						key: "settings.downloadFailed"
					});
				} finally {
					setDownloadBusy(false);
				}
			}, [downloadBusy, refresh]);
			/**
			* Open a guided-installation session for one missing prerequisite. The
			* prompt lands as the new session's unsent draft — nothing is installed
			* or executed until the user reviews the prompt and sends it, then every
			* install action follows the normal DSH permission prompts. When this
			* composition cannot open a session, the same prompt is copied to the
			* clipboard and shown for manual pasting instead.
			*/
			const openGuidedInstall = (0, react.useCallback)(async (topic) => {
				const prompt = buildGuidedInstallPrompt(topic, clientOsFromNavigator());
				let opened = false;
				try {
					opened = props.startGuidedSession?.(prompt) === true;
				} catch {
					opened = false;
				}
				if (opened) {
					setGuidedFallback(null);
					setGuidedNotice({
						topic,
						tone: "ok",
						key: "settings.guidedSessionOpened"
					});
					return;
				}
				setGuidedFallback({
					topic,
					text: prompt
				});
				const copied = await copyTextToClipboard(prompt);
				setGuidedNotice({
					topic,
					tone: copied ? "ok" : "info",
					key: copied ? "settings.guidedPromptCopied" : "settings.guidedPromptReady"
				});
			}, [props.startGuidedSession]);
			if (view !== "page") return null;
			const style = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("style", { children: CLIENT_CSS });
			if (loadState === "loading" && status === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [style, /* @__PURE__ */ (0, react_jsx_runtime.jsx)("section", {
				className: "vc-settings",
				"aria-label": t("settings.heading"),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "vc-settingsLoading",
					role: "status",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "vc-spinner",
						"aria-hidden": "true"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("settings.loading") })]
				})
			})] });
			if (status === null || draft === null) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [style, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "vc-settings",
				"aria-label": t("settings.heading"),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
					className: "vc-errorText",
					role: "alert",
					children: t("settings.loadError")
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "vc-settingsFooter",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "vc-secondary",
						onClick: loadAgain,
						children: t("settings.retry")
					})
				})]
			})] });
			const canEdit = status.editable;
			const lockedForEdit = !canEdit;
			const running = downloadState === "running";
			const managerReady = status.manager.state === "ready";
			const acceptsLanguage = draftModel?.acceptsLanguage === true;
			const languageValue = !acceptsLanguage || draft.language === "auto" || draft.language === "" || availableLanguages.includes(draft.language) ? draft.language || "auto" : "auto";
			const backendValue = draft.backend === "auto" || status.backends.some((backend) => backend.id === draft.backend) ? draft.backend : "auto";
			const maxDurationValue = String(normalizeMaxDurationSeconds(draft.maxDurationSeconds));
			const persistentServerValue = normalizePersistentServer(draft.persistentServer);
			const idleUnloadValue = String(normalizeIdleUnloadMs(draft.idleUnloadMs));
			const dictationModeValue = normalizeDictationMode(draft.dictationMode);
			const silenceStopValue = String(normalizeSilenceStopSeconds(draft.silenceStopSeconds));
			const silenceStopEnabled = silenceStopValue !== "0";
			const pushToTalk = dictationModeValue === "push-to-talk";
			const autoReadAfterInsertValue = normalizeAutoReadAfterInsert(draft.autoReadAfterInsert);
			const autoReadAssistantRepliesValue = normalizeAutoReadAssistantReplies(draft.autoReadAssistantReplies);
			const readAloudScopeValue = normalizeReadAloudScope(draft.readAloudScope);
			const vadDownload = status.vadDownloads[0];
			const vadDownloadRunning = running && vadDownloadRef.current !== "" && (status.download.packageId ?? "") === vadDownloadRef.current;
			const modelValue = status.models.some((model) => model.id === draft.model) ? draft.model : "";
			const currentModel = status.modelId === "" ? "" : status.models.find((model) => model.id === status.modelId)?.label ?? status.modelId;
			const explicitModelMissing = status.settings.model !== "" && status.models.length > 0 && status.modelId === "";
			const selectedDownload = status.downloads.find((option) => option.id === downloadId);
			const downloadingLabel = status.download.label ?? selectedDownload?.label ?? "";
			const percent = status.download.percent;
			const progressLabel = percent !== void 0 ? `${percent} %` : void 0;
			const selectedDownloadSize = selectedDownload?.sizeBytes ?? null;
			const freeSpaceBytes = status.modelsRootFreeBytes;
			const selectedDownloadSizeLabel = selectedDownloadSize === null ? "" : formatByteSize(selectedDownloadSize, localeId);
			const freeSpaceLabel = freeSpaceBytes === null ? "" : formatByteSize(freeSpaceBytes, localeId);
			const insufficientSpace = selectedDownloadSize !== null && freeSpaceBytes !== null && selectedDownloadSize > freeSpaceBytes;
			const canDownload = canEdit && managerReady && !running && !downloadBusy && downloadId !== "" && !insufficientSpace;
			const ttsModelValue = status.ttsModels.some((model) => model.id === draft.ttsModel) ? draft.ttsModel : "";
			const currentTtsModel = status.ttsModelId === "" ? "" : status.ttsModels.find((model) => model.id === status.ttsModelId)?.label ?? status.ttsModelId;
			const explicitTtsMissing = status.settings.ttsModel !== "" && status.ttsModels.length > 0 && status.ttsModelId === "";
			const ttsVoices = draftTtsModel?.voices ?? [];
			const ttsVoiceValue = draft.ttsVoice !== "" && ttsVoices.includes(draft.ttsVoice) ? draft.ttsVoice : "";
			const ttsLanguages = draftTtsModel?.languages ?? [];
			const ttsLanguageValue = draft.ttsLanguage === "auto" || draft.ttsLanguage === "" || ttsLanguages.includes(draft.ttsLanguage) ? draft.ttsLanguage || "auto" : "auto";
			const ttsLanguageOptions = ttsLanguages.map((code) => ({
				code,
				label: languageLabel(code, localeId)
			})).sort((a, b) => a.label.localeCompare(b.label, localeId));
			const selectedTtsDownload = status.ttsDownloads.find((option) => option.id === ttsDownloadId);
			const selectedTtsDownloadSize = selectedTtsDownload?.sizeBytes ?? null;
			const selectedTtsDownloadSizeLabel = selectedTtsDownloadSize === null ? "" : formatByteSize(selectedTtsDownloadSize, localeId);
			const insufficientTtsSpace = selectedTtsDownloadSize !== null && freeSpaceBytes !== null && selectedTtsDownloadSize > freeSpaceBytes;
			const canDownloadTts = canEdit && managerReady && !running && !downloadBusy && ttsDownloadId !== "" && !insufficientTtsSpace;
			const ttsDownloadRunning = running && ttsDownloadRef.current !== "" && (status.download.packageId ?? "") === ttsDownloadRef.current;
			const canBrowse = props.renderFactorySlot !== void 0 && (props.canBrowseDirectories?.() ?? true);
			const detectedCli = status.detectedCli;
			const autoDetected = detectedCli !== void 0 && status.settings.cliPath === "" && draft.cliPath === detectedCli.path;
			const diagnosticStale = diagnosticText !== "" && diagnosticFingerprint !== diagnosticStatusFingerprint(status);
			const modelOptionLabel = (model) => model.sizeBytes === null ? model.label : `${model.label} · ${formatByteSize(model.sizeBytes, localeId)}`;
			const handleOpenShortcuts = () => {
				let opened = false;
				try {
					opened = props.openShortcuts?.() === true;
				} catch {
					opened = false;
				}
				setShortcutOpenFailed(!opened);
			};
			const copyDiagnostic = async () => {
				const report = buildDiagnosticReport(status, t);
				setDiagnosticText(report);
				setDiagnosticFingerprint(diagnosticStatusFingerprint(status));
				setDiagnosticNotice(await copyTextToClipboard(report) ? "copied" : "failed");
			};
			const showDiagnostic = () => {
				try {
					diagnosticSectionRef.current?.scrollIntoView({ block: "start" });
				} catch {}
				diagnosticCopyRef.current?.focus();
			};
			const handlePathInput = (field, value) => {
				setPathNotice(null);
				updateField(field, value, true);
			};
			const runDetect = async () => {
				if (!canEdit || detectBusy) return;
				setDetectBusy(true);
				setDetectNotice(null);
				setPathNotice(null);
				try {
					const result = await detectCli();
					if (result.outcome === "found") {
						updateField("cliPath", result.path);
						setDetectNotice({
							tone: "ok",
							key: "settings.cliFound",
							version: result.version
						});
					} else setDetectNotice({
						tone: "info",
						key: "settings.cliDetectNotFound"
					});
				} catch {
					setDetectNotice({
						tone: "error",
						key: "settings.cliDetectFailed"
					});
				} finally {
					setDetectBusy(false);
				}
			};
			const pastePath = async (field) => {
				setPathNotice(null);
				let value = "";
				try {
					if (typeof navigator === "undefined" || typeof navigator.clipboard?.readText !== "function") throw new Error("clipboard-unavailable");
					value = normalizeClipboardPath(await navigator.clipboard.readText());
				} catch {
					setPathNotice({
						field,
						key: "settings.pasteFailed"
					});
					return;
				}
				if (value === "") {
					setPathNotice({
						field,
						key: "settings.pasteFailed"
					});
					return;
				}
				updateField(field, value);
			};
			const chooseModelsFolder = () => {
				if (!canEdit || !canBrowse) return;
				setPathNotice(null);
				setBrowseTarget("modelsRoot");
			};
			const chooseProgram = () => {
				if (!canEdit || programPickerBusy || draft === null) return;
				setPathNotice(null);
				setProgramPickerBusy(true);
				pickProgramFile(draft.cliPath, t("filePicker.title")).then((result) => {
					if (result.outcome === "picked") {
						updateField("cliPath", result.path);
						setProgramPickerOpen(false);
					} else if (result.outcome === "unavailable") setProgramPickerOpen(true);
				}).catch(() => {
					setProgramPickerOpen(true);
				}).finally(() => {
					setProgramPickerBusy(false);
				});
			};
			const handlePicked = (path) => {
				if (browseTarget === null) return;
				setBrowseTarget(null);
				updateField("modelsRoot", path);
			};
			const handleBrowseCancel = () => {
				setBrowseTarget(null);
			};
			const handleBrowseError = () => {
				setBrowseTarget(null);
				setPathNotice({
					field: "modelsRoot",
					key: "settings.browseCliFailed"
				});
			};
			const renderGuidedInstall = (topic) => {
				const buttonKey = topic === "python" ? "settings.guidedInstallPython" : "settings.guidedInstallAudioCpp";
				const notice = guidedNotice?.topic === topic ? guidedNotice : null;
				const fallback = guidedFallback?.topic === topic ? guidedFallback : null;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "vc-guidedInstall",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "vc-secondary",
							onClick: () => {
								openGuidedInstall(topic);
							},
							children: t(buttonKey)
						}),
						notice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: notice.tone === "ok" ? "vc-successText" : "vc-help",
							role: "status",
							children: t(notice.key)
						}),
						fallback !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
							className: "vc-diagnosticText",
							readOnly: true,
							value: fallback.text,
							rows: Math.min(16, Math.max(6, fallback.text.split("\n").length)),
							"aria-label": t(buttonKey),
							spellCheck: false
						})
					]
				});
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				style,
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "vc-settings",
					"aria-label": t("settings.heading"),
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-settingsHead",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-settingsHeadRow",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
										className: "vc-settingsTitle",
										children: t("settings.heading")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("a", {
										className: "vc-secondary vc-starButton",
										href: VOICE_CLI_REPO_URL,
										target: "_blank",
										rel: "noopener noreferrer",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "vc-starIcon",
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StarIcon, { size: 15 })
										}), t("credits.starPlugin")]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-settingsIntro",
									children: t("settings.intro")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-shortcutHelp",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										className: "vc-help",
										children: t("settings.shortcutHint")
									}), props.openShortcuts !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-linkAction",
										onClick: handleOpenShortcuts,
										children: t("settings.shortcutAction")
									})]
								}),
								shortcutOpenFailed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-errorText",
									role: "alert",
									children: t("settings.shortcutUnavailable")
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							className: "vc-install",
							"aria-label": t("install.title"),
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
									className: "vc-installTitle",
									children: t("install.title")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-installBody",
									children: t("install.body")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-installLinks",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("a", {
											className: "vc-platformLink",
											href: AUDIO_CPP_LATEST_RELEASE_URL,
											target: "_blank",
											rel: "noopener noreferrer",
											children: [t("install.windows"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												"aria-hidden": "true",
												children: "↗"
											})]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("a", {
											className: "vc-platformLink",
											href: AUDIO_CPP_LATEST_RELEASE_URL,
											target: "_blank",
											rel: "noopener noreferrer",
											children: [t("install.macos"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												"aria-hidden": "true",
												children: "↗"
											})]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("a", {
											className: "vc-platformLink",
											href: AUDIO_CPP_LATEST_RELEASE_URL,
											target: "_blank",
											rel: "noopener noreferrer",
											children: [t("install.linux"), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												"aria-hidden": "true",
												children: "↗"
											})]
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-installExamples",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-installExamplesHeading",
											children: t("install.pickHeading")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dl", {
											className: "vc-installList",
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-installRow",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("install.exampleWindows") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "audio-v…-bin-windows-x64-cpu-portable.zip" }) })]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-installRow",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("install.exampleWindowsCuda") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("dd", { children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "audio-v…-bin-windows-x64-cuda12.4.zip" }),
														" + ",
														/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "audio-v…-cudart-windows-x64-cuda12.4.zip" })
													] })]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-installRow",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("install.exampleMacApple") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "audio-v…-bin-macos-arm64-metal.tar.gz" }) })]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-installRow",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("install.exampleMacIntel") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "audio-v…-bin-macos-x64-cpu.tar.gz" }) })]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-installRow",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", { children: t("install.exampleLinux") }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: "audio-v…-bin-ubuntu-x64-cpu-portable.tar.gz" }) })]
												})
											]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("install.hint")
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "vc-credits",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("a", {
										className: "vc-creditBadge",
										href: AUDIO_CPP_REPO_URL,
										target: "_blank",
										rel: "noopener noreferrer",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("img", {
												className: "vc-creditAvatar",
												src: AUDIO_CPP_CREATOR_AVATAR_URL,
												alt: "",
												width: 26,
												height: 26,
												loading: "lazy"
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: "vc-creditBadgeBy",
												children: t("credits.poweredBy")
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
												className: "vc-creditBadgeName",
												children: "audio.cpp"
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: "vc-creditBadgeBy",
												children: [
													t("credits.createdBy"),
													" @",
													AUDIO_CPP_CREATOR_NAME
												]
											})
										]
									})
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-banner",
							"data-tone": status.ready ? "ok" : void 0,
							role: "status",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "vc-bannerDot",
								"aria-hidden": "true"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "vc-bannerText",
								children: [t(status.ready ? "settings.ready" : "settings.notReady"), !status.ready && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [" ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "vc-linkAction",
									onClick: showDiagnostic,
									children: t("settings.diagnosticBannerHint")
								})] })]
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
							className: "vc-form",
							onSubmit: handleSubmit,
							noValidate: true,
							"aria-busy": saving || void 0,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-cli`,
										children: t("settings.cliLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-pathRow",
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
														id: `${baseId}-cli`,
														className: "vc-input",
														type: "text",
														value: draft.cliPath,
														placeholder: t("settings.cliPlaceholder"),
														onChange: (event) => handlePathInput("cliPath", event.target.value),
														onBlur: () => flushSave(),
														disabled: lockedForEdit,
														spellCheck: false,
														autoComplete: "off"
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-iconButton",
														"aria-label": `${t("settings.pastePath")} : ${t("settings.cliLabel")}`,
														title: t("settings.pastePath"),
														onClick: () => {
															pastePath("cliPath");
														},
														disabled: lockedForEdit,
														children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PasteIcon, { size: 15 })
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
														type: "button",
														className: "vc-secondary vc-browseButton",
														onClick: chooseProgram,
														disabled: lockedForEdit || programPickerBusy,
														"aria-busy": programPickerBusy,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FileIcon, { size: 15 }), t("settings.chooseProgram")]
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-secondary vc-browseButton",
														onClick: () => {
															runDetect();
														},
														disabled: lockedForEdit || detectBusy,
														"aria-busy": detectBusy,
														children: t(detectBusy ? "settings.cliDetecting" : "settings.cliDetect")
													})
												]
											}),
											pathNotice?.field === "cliPath" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												role: "alert",
												children: t(pathNotice.key)
											}),
											detectNotice !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: detectNotice.tone === "ok" ? "vc-successText" : detectNotice.tone === "error" ? "vc-errorText" : "vc-help",
												role: detectNotice.tone === "error" ? "alert" : "status",
												children: t(detectNotice.key, detectNotice.version === void 0 ? void 0 : { version: detectNotice.version })
											}) : autoDetected && detectedCli !== void 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.cliFound", { version: detectedCli.version })
											}) : status.cli.state === "ready" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.cliFound", { version: status.cli.version ?? "" })
											}) : status.cli.state === "missing" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.cliMissing")
											}) : status.cli.state === "error" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.cliError")
											}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.cliNotConfigured")
											}),
											status.cli.state !== "ready" && status.cli.state !== "not-configured" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.cliHelp")
											}),
											status.cli.state === "not-configured" && !autoDetected && detectNotice === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.cliDetectHelp")
											}),
											(status.cli.state === "missing" || status.cli.state === "not-configured") && !autoDetected && renderGuidedInstall("audio-cpp")
										]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-models-root`,
										children: t("settings.modelsRootLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-pathRow",
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
														id: `${baseId}-models-root`,
														className: "vc-input",
														type: "text",
														value: draft.modelsRoot,
														placeholder: t("settings.modelsRootPlaceholder"),
														onChange: (event) => handlePathInput("modelsRoot", event.target.value),
														onBlur: () => flushSave(),
														disabled: lockedForEdit,
														spellCheck: false,
														autoComplete: "off"
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-iconButton",
														"aria-label": `${t("settings.pastePath")} : ${t("settings.modelsRootLabel")}`,
														title: t("settings.pastePath"),
														onClick: () => {
															pastePath("modelsRoot");
														},
														disabled: lockedForEdit,
														children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(PasteIcon, { size: 15 })
													}),
													canBrowse && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
														type: "button",
														className: "vc-secondary vc-browseButton",
														onClick: chooseModelsFolder,
														disabled: lockedForEdit,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FolderIcon, { size: 15 }), t("settings.browseFolder")]
													})
												]
											}),
											pathNotice?.field === "modelsRoot" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												role: "alert",
												children: t(pathNotice.key)
											}),
											status.catalog.state === "missing" && status.cli.state === "ready" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.catalogMissing")
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.modelsRootHelp")
											})
										]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-model`,
										children: t("settings.modelLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
												id: `${baseId}-model`,
												className: "vc-select",
												value: modelValue,
												onChange: (event) => updateField("model", event.target.value),
												disabled: lockedForEdit,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "",
													children: t("settings.modelAuto")
												}), modelGroups.map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
													label: group.familyName,
													children: group.models.map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
														value: model.id,
														children: modelOptionLabel(model)
													}, model.id))
												}, group.family))]
											}),
											explicitModelMissing && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.modelExplicitMissing")
											}),
											status.models.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.modelNone")
											}),
											status.autoModel && currentModel !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.modelAutoCurrent", { model: currentModel })
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.modelHelp")
											})
										]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-language`,
										children: t("settings.languageLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											id: `${baseId}-language`,
											className: "vc-select",
											value: languageValue,
											onChange: (event) => updateField("language", event.target.value),
											disabled: lockedForEdit || !acceptsLanguage,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "auto",
												children: t("settings.languageAuto")
											}), languageOptions.map((option) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: option.code,
												children: option.label
											}, option.code))]
										}), draftModel !== void 0 && !draftModel.acceptsLanguage ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.languageAutomaticOnly")
										}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.languageHelp")
										})]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-backend`,
										children: t("settings.backendLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
												id: `${baseId}-backend`,
												className: "vc-select",
												value: backendValue,
												onChange: (event) => updateField("backend", event.target.value),
												disabled: lockedForEdit,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "auto",
													children: t("settings.backendAuto")
												}), status.backends.map((backend) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: backend.id,
													children: backendLabel(backend)
												}, backend.id))]
											}),
											status.setupIssue === "backend" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.backendUnavailable")
											}),
											backendValue === "auto" && status.activeBackend !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.backendAutoCurrent", { backend: backendLabel(status.activeBackend) })
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.backendHelp")
											})
										]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-tts-model`,
										children: t("settings.readingVoiceLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
												id: `${baseId}-tts-model`,
												className: "vc-select",
												value: ttsModelValue,
												onChange: (event) => updateField("ttsModel", event.target.value),
												disabled: lockedForEdit,
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "",
													children: t("settings.readingVoiceAuto")
												}), ttsModelGroups.map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
													label: group.familyName,
													children: group.models.map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
														value: model.id,
														children: modelOptionLabel(model)
													}, model.id))
												}, group.family))]
											}),
											explicitTtsMissing && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.readingVoiceExplicitMissing")
											}),
											status.ttsModels.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-errorText",
												children: t("settings.readingVoiceNone")
											}),
											status.ttsAutoModel && currentTtsModel !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.readingVoiceAutoCurrent", { model: currentTtsModel })
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.readingVoiceHelp")
											})
										]
									})]
								}),
								ttsVoices.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-tts-voice`,
										children: t("settings.voiceLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											id: `${baseId}-tts-voice`,
											className: "vc-select",
											value: ttsVoiceValue,
											onChange: (event) => updateField("ttsVoice", event.target.value),
											disabled: lockedForEdit,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "",
												children: t("settings.voiceAuto")
											}), ttsVoices.map((voice) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: voice,
												children: voice
											}, voice))]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.voiceHelp")
										})]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-tts-language`,
										children: t("settings.readingLanguageLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											id: `${baseId}-tts-language`,
											className: "vc-select",
											value: ttsLanguageValue,
											onChange: (event) => updateField("ttsLanguage", event.target.value),
											disabled: lockedForEdit || ttsLanguageOptions.length === 0,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "auto",
												children: t("settings.languageAuto")
											}), ttsLanguageOptions.map((option) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: option.code,
												children: option.label
											}, option.code))]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.readingLanguageHelp")
										})]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-reading-scope`,
										children: t("settings.readingScopeLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											id: `${baseId}-reading-scope`,
											className: "vc-select",
											value: readAloudScopeValue,
											onChange: (event) => updateField("readAloudScope", event.target.value),
											disabled: lockedForEdit,
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "both",
													children: t("settings.readingScopeBoth")
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "draft",
													children: t("settings.readingScopeDraft")
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: "assistant",
													children: t("settings.readingScopeAssistant")
												})
											]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.readingScopeHelp")
										})]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-field",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-fieldLabel",
										htmlFor: `${baseId}-persistent-server`,
										children: t("settings.persistentServerLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-fieldControl",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											id: `${baseId}-persistent-server`,
											className: "vc-select",
											value: persistentServerValue,
											onChange: (event) => updateField("persistentServer", event.target.value),
											disabled: lockedForEdit,
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "off",
												children: t("settings.persistentServerOff")
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "on",
												children: t("settings.persistentServerOn")
											})]
										}), persistentServerValue === "on" && status.server.state === "ready" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.persistentServerReady")
										}) : persistentServerValue === "on" && status.server.state === "failed" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.persistentServerFailed")
										}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.persistentServerHelp")
										})]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
									className: "vc-advanced",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("settings.advanced") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "vc-advancedBody",
										children: [
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-field",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
													className: "vc-fieldLabel",
													htmlFor: `${baseId}-dictation-mode`,
													children: t("settings.dictationModeLabel")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-fieldControl",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
														id: `${baseId}-dictation-mode`,
														className: "vc-select",
														value: dictationModeValue,
														onChange: (event) => updateField("dictationMode", event.target.value),
														disabled: lockedForEdit,
														children: DICTATION_MODE_OPTIONS.map((mode) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
															value: mode,
															children: t(mode === "push-to-talk" ? "settings.dictationModePushToTalk" : "settings.dictationModeToggle")
														}, mode))
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t("settings.dictationModeHelp")
													})]
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-field",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
													className: "vc-fieldLabel",
													htmlFor: `${baseId}-silence-stop`,
													children: t("settings.silenceStopLabel")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-fieldControl",
													children: [
														/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
															id: `${baseId}-silence-stop`,
															className: "vc-select",
															value: silenceStopValue,
															onChange: (event) => updateField("silenceStopSeconds", event.target.value),
															disabled: lockedForEdit || pushToTalk,
															children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
																value: "0",
																children: t("settings.silenceStopOff")
															}), SILENCE_STOP_OPTIONS_SECONDS.filter((seconds) => seconds > 0).map((seconds) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
																value: String(seconds),
																children: t(seconds === 1 ? "settings.silenceStop1Second" : `settings.silenceStop${seconds}Seconds`)
															}, seconds))]
														}),
														pushToTalk && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
															className: "vc-help",
															children: t("settings.silenceStopPushToTalkHelp")
														}),
														!pushToTalk && !silenceStopEnabled && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
															className: "vc-help",
															children: t("settings.silenceStopHelp")
														}),
														!pushToTalk && silenceStopEnabled && status.vadModelId !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
															className: "vc-help",
															children: t("settings.silenceStopHelpVadReady")
														}),
														!pushToTalk && silenceStopEnabled && status.vadModelId === "" && vadDownloadRunning && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
															className: "vc-help",
															role: "status",
															children: t("settings.downloading", { model: status.download.label ?? vadDownload?.label ?? "" })
														}),
														!pushToTalk && silenceStopEnabled && status.vadModelId === "" && !vadDownloadRunning && vadDownload !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
															className: "vc-help",
															children: t("settings.silenceStopHelpVadMissing")
														}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
															type: "button",
															className: "vc-secondary",
															onClick: () => beginVadDownload(vadDownload.id),
															disabled: !canEdit || running || downloadBusy,
															children: t("settings.silenceStopVadDownloadButton")
														})] }),
														!pushToTalk && silenceStopEnabled && status.vadModelId === "" && vadDownload === void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
															className: "vc-help",
															children: t("settings.silenceStopHelpVadUnavailable")
														})
													]
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-field",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
													className: "vc-fieldLabel",
													htmlFor: `${baseId}-auto-read-after-insert`,
													children: t("settings.autoReadAfterInsertLabel")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-fieldControl",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
														id: `${baseId}-auto-read-after-insert`,
														className: "vc-select",
														value: autoReadAfterInsertValue,
														onChange: (event) => updateField("autoReadAfterInsert", event.target.value),
														disabled: lockedForEdit,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
															value: "off",
															children: t("settings.persistentServerOff")
														}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
															value: "on",
															children: t("settings.persistentServerOn")
														})]
													}), autoReadAfterInsertValue === "on" && status.ttsModelId === "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t("settings.autoReadAfterInsertHelpNoVoice")
													}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t("settings.autoReadAfterInsertHelp")
													})]
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-field",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
													className: "vc-fieldLabel",
													htmlFor: `${baseId}-auto-read-assistant-replies`,
													children: t("settings.autoReadAssistantRepliesLabel")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-fieldControl",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
														id: `${baseId}-auto-read-assistant-replies`,
														className: "vc-select",
														value: autoReadAssistantRepliesValue,
														onChange: (event) => updateField("autoReadAssistantReplies", event.target.value),
														disabled: lockedForEdit,
														children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
															value: "off",
															children: t("settings.persistentServerOff")
														}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
															value: "on",
															children: t("settings.persistentServerOn")
														})]
													}), autoReadAssistantRepliesValue === "on" && status.ttsModelId === "" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t("settings.autoReadAssistantRepliesHelpNoVoice")
													}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t("settings.autoReadAssistantRepliesHelp")
													})]
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-field",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
													className: "vc-fieldLabel",
													htmlFor: `${baseId}-server-idle-unload`,
													children: t("settings.idleUnloadLabel")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-fieldControl",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
														id: `${baseId}-server-idle-unload`,
														className: "vc-select",
														value: idleUnloadValue,
														onChange: (event) => updateField("idleUnloadMs", event.target.value),
														disabled: lockedForEdit || persistentServerValue !== "on",
														children: IDLE_UNLOAD_OPTIONS_MS.map((ms) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
															value: String(ms),
															children: t(ms === 0 ? "settings.idleUnloadNever" : ms === 6e4 ? "settings.idleUnload1Minute" : ms === 3e5 ? "settings.idleUnload5Minutes" : ms === 6e5 ? "settings.idleUnload10Minutes" : "settings.idleUnload30Minutes")
														}, ms))
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t(persistentServerValue === "on" ? "settings.idleUnloadHelp" : "settings.idleUnloadHelpOff")
													})]
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-field",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
													className: "vc-fieldLabel",
													htmlFor: `${baseId}-max-duration`,
													children: t("settings.maxDurationLabel")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-fieldControl",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
														id: `${baseId}-max-duration`,
														className: "vc-select",
														value: maxDurationValue,
														onChange: (event) => updateField("maxDurationSeconds", event.target.value),
														disabled: lockedForEdit,
														children: RECORDING_DURATION_OPTIONS.map((seconds) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
															value: String(seconds),
															children: t(`settings.maxDuration${seconds / 60}Minutes`)
														}, seconds))
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t("settings.maxDurationHelp")
													})]
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-field",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
													className: "vc-fieldLabel",
													htmlFor: `${baseId}-python`,
													children: t("settings.pythonLabel")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-fieldControl",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
														id: `${baseId}-python`,
														className: "vc-input",
														type: "text",
														value: draft.pythonPath,
														placeholder: t("settings.pythonPlaceholder"),
														onChange: (event) => updateField("pythonPath", event.target.value, true),
														onBlur: () => flushSave(),
														disabled: lockedForEdit,
														spellCheck: false,
														autoComplete: "off"
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t("settings.pythonHelp")
													})]
												})]
											}),
											/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-field",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
													className: "vc-fieldLabel",
													htmlFor: `${baseId}-manager`,
													children: t("settings.managerLabel")
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-fieldControl",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
														id: `${baseId}-manager`,
														className: "vc-input",
														type: "text",
														value: draft.modelManagerPath,
														placeholder: t("settings.managerPlaceholder"),
														onChange: (event) => updateField("modelManagerPath", event.target.value, true),
														onBlur: () => flushSave(),
														disabled: lockedForEdit,
														spellCheck: false,
														autoComplete: "off"
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
														className: "vc-help",
														children: t("settings.managerHelp")
													})]
												})]
											})
										]
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-settingsFooter",
									children: [
										saveNotice?.tone === "error" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-errorText",
											role: "alert",
											children: t(saveNotice.key)
										}) : saving || dirty ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											role: "status",
											children: t("settings.saving")
										}) : saveNotice !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-successText",
											role: "status",
											children: t(saveNotice.key)
										}) : null,
										!canEdit && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.readOnly")
										}),
										running && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.downloadBusySave")
										})
									]
								})
							]
						}),
						status.models.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-installed",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
									className: "vc-subTitle",
									children: t("settings.installedHeading")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-downloadIntro",
									children: t("settings.installedIntro")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
									className: "vc-modelList",
									children: status.models.map((model) => {
										const inUse = draft.model === model.id || status.settings.model === model.id;
										const confirming = removeConfirmId === model.id;
										const removing = removeBusyId === model.id;
										return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
											className: "vc-modelRow",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-modelMain",
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
														className: "vc-modelLabel",
														children: model.label
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
														className: "vc-modelMeta",
														children: [model.sizeBytes !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: "vc-help",
															children: t("settings.modelSizeOnDisk", { size: formatByteSize(model.sizeBytes, localeId) })
														}), inUse && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: "vc-help",
															children: t("settings.modelInUse")
														})]
													}),
													!confirming && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-secondary vc-removeButton",
														"aria-label": `${t("settings.removeModel")} : ${model.label}`,
														"aria-busy": removing,
														onClick: () => {
															setRemoveNotice(null);
															setRemoveConfirmId(model.id);
														},
														disabled: !canEdit || inUse || running || removeBusyId !== "",
														children: t("settings.removeModel")
													})
												]
											}), confirming && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-removeConfirm",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
													className: "vc-help",
													role: "alert",
													children: model.sizeBytes !== null ? t("settings.removeConfirm", {
														model: model.label,
														size: formatByteSize(model.sizeBytes, localeId)
													}) : t("settings.removeConfirmNoSize", { model: model.label })
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-downloadRow",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-secondary vc-removeButton",
														"aria-busy": removing,
														onClick: () => {
															confirmRemove(model);
														},
														disabled: !canEdit || removing,
														children: t("settings.removeConfirmButton")
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-secondary",
														onClick: () => setRemoveConfirmId(""),
														disabled: removing,
														children: t("cancel")
													})]
												})]
											})]
										}, model.id);
									})
								}),
								removeNotice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: removeNotice.tone === "ok" ? "vc-successText" : "vc-errorText",
									role: removeNotice.tone === "ok" ? "status" : "alert",
									children: noticeText(removeNotice)
								})
							]
						}),
						status.ttsModels.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-installed",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
									className: "vc-subTitle",
									children: t("settings.ttsInstalledHeading")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-downloadIntro",
									children: t("settings.ttsInstalledIntro")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
									className: "vc-modelList",
									children: status.ttsModels.map((model) => {
										const inUse = draft.ttsModel === model.id || status.settings.ttsModel === model.id;
										const confirming = removeConfirmId === model.id;
										const removing = removeBusyId === model.id;
										return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
											className: "vc-modelRow",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-modelMain",
												children: [
													/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
														className: "vc-modelLabel",
														children: model.label
													}),
													/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
														className: "vc-modelMeta",
														children: [model.sizeBytes !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: "vc-help",
															children: t("settings.modelSizeOnDisk", { size: formatByteSize(model.sizeBytes, localeId) })
														}), inUse && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
															className: "vc-help",
															children: t("settings.ttsModelInUse")
														})]
													}),
													!confirming && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-secondary vc-removeButton",
														"aria-label": `${t("settings.removeModel")} : ${model.label}`,
														"aria-busy": removing,
														onClick: () => {
															setRemoveNotice(null);
															setRemoveConfirmId(model.id);
														},
														disabled: !canEdit || inUse || running || removeBusyId !== "",
														children: t("settings.removeModel")
													})
												]
											}), confirming && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
												className: "vc-removeConfirm",
												children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
													className: "vc-help",
													role: "alert",
													children: model.sizeBytes !== null ? t("settings.removeConfirm", {
														model: model.label,
														size: formatByteSize(model.sizeBytes, localeId)
													}) : t("settings.removeConfirmNoSize", { model: model.label })
												}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
													className: "vc-downloadRow",
													children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-secondary vc-removeButton",
														"aria-busy": removing,
														onClick: () => {
															confirmRemove(model);
														},
														disabled: !canEdit || removing,
														children: t("settings.removeConfirmButton")
													}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
														type: "button",
														className: "vc-secondary",
														onClick: () => setRemoveConfirmId(""),
														disabled: removing,
														children: t("cancel")
													})]
												})]
											})]
										}, model.id);
									})
								}),
								status.models.length === 0 && removeNotice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: removeNotice.tone === "ok" ? "vc-successText" : "vc-errorText",
									role: removeNotice.tone === "ok" ? "status" : "alert",
									children: noticeText(removeNotice)
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-download",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
									className: "vc-subTitle",
									children: t("settings.downloadHeading")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-downloadIntro",
									children: t("settings.downloadIntro")
								}),
								status.downloads.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-downloadRow",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
										className: "vc-select",
										"aria-label": t("settings.downloadLabel"),
										value: downloadId,
										onChange: (event) => setDownloadId(event.target.value),
										disabled: running || downloadBusy || !canEdit,
										children: status.downloads.map((option) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: option.id,
											children: modelOptionLabel(option)
										}, option.id))
									}), running ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-secondary",
										onClick: () => {
											stopDownload();
										},
										disabled: downloadBusy || !canEdit,
										children: t("settings.downloadCancel")
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-primary",
										onClick: () => {
											beginDownload();
										},
										disabled: !canDownload,
										children: t("settings.downloadButton")
									})]
								}),
								!running && selectedDownloadSize !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									children: t("settings.downloadNeedsSize", { size: selectedDownloadSizeLabel })
								}),
								!running && freeSpaceBytes !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									children: t("settings.downloadSpaceFree", { free: freeSpaceLabel })
								}),
								!running && insufficientSpace && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-errorText",
									role: "alert",
									children: t("settings.downloadInsufficientSpace", {
										size: selectedDownloadSizeLabel,
										free: freeSpaceLabel
									})
								}),
								running && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-downloadStatus",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											role: "status",
											children: downloadingLabel !== "" ? t("settings.downloading", { model: downloadingLabel }) : t("settings.downloadingUnknown")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: "vc-progress",
											role: "progressbar",
											"aria-label": t("settings.downloadLabel"),
											"aria-valuemin": 0,
											"aria-valuemax": 100,
											"aria-valuenow": percent,
											"aria-valuetext": progressLabel,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: "vc-progressBar",
												"data-indeterminate": percent === void 0 ? "true" : void 0,
												style: percent === void 0 ? void 0 : { width: `${percent}%` }
											})
										}),
										progressLabel !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: progressLabel
										})
									]
								}),
								!running && !managerReady && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
										className: "vc-help",
										children: [t(managerUnavailableKey(status.manager.reason)), status.manager.reason === "python-missing" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [" ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
											className: "vc-linkAction",
											href: "https://www.python.org/downloads/",
											target: "_blank",
											rel: "noreferrer",
											children: t("settings.downloadPythonLink")
										})] })]
									}),
									status.manager.reason === "python-missing" && renderGuidedInstall("python"),
									status.manager.reason === "manager-missing" && renderGuidedInstall("audio-cpp")
								] }),
								!running && managerReady && status.downloads.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									children: t("settings.downloadNone")
								}),
								downloadNotice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: downloadNotice.tone === "error" ? "vc-errorText" : downloadNotice.tone === "ok" ? "vc-successText" : "vc-help",
									role: downloadNotice.tone === "error" ? "alert" : "status",
									children: noticeText(downloadNotice)
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-download",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
									className: "vc-subTitle",
									children: t("settings.ttsDownloadHeading")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-downloadIntro",
									children: t("settings.ttsDownloadIntro")
								}),
								status.ttsDownloads.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-downloadRow",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
										className: "vc-select",
										"aria-label": t("settings.ttsDownloadLabel"),
										value: ttsDownloadId,
										onChange: (event) => setTtsDownloadId(event.target.value),
										disabled: running || downloadBusy || !canEdit,
										children: status.ttsDownloads.map((option) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: option.id,
											children: modelOptionLabel(option)
										}, option.id))
									}), running ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-secondary",
										onClick: () => {
											stopDownload();
										},
										disabled: downloadBusy || !canEdit,
										children: t("settings.downloadCancel")
									}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-primary",
										onClick: () => {
											beginTtsDownload();
										},
										disabled: !canDownloadTts,
										children: t("settings.ttsDownloadButton")
									})]
								}),
								!running && selectedTtsDownloadSize !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									children: t("settings.downloadNeedsSize", { size: selectedTtsDownloadSizeLabel })
								}),
								!running && selectedTtsDownload !== void 0 && freeSpaceBytes !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									children: t("settings.downloadSpaceFree", { free: freeSpaceLabel })
								}),
								!running && insufficientTtsSpace && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-errorText",
									role: "alert",
									children: t("settings.downloadInsufficientSpace", {
										size: selectedTtsDownloadSizeLabel,
										free: freeSpaceLabel
									})
								}),
								ttsDownloadRunning && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									role: "status",
									children: t("settings.downloading", { model: status.download.label ?? selectedTtsDownload?.label ?? "" })
								}),
								!running && managerReady && status.ttsDownloads.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									children: t("settings.ttsDownloadNone")
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
							ref: (node) => {
								diagnosticSectionRef.current = node;
							},
							className: "vc-diagnostic",
							"aria-label": t("settings.diagnosticHeading"),
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", {
									className: "vc-subTitle",
									children: t("settings.diagnosticHeading")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-downloadIntro",
									children: t("settings.diagnosticHint")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "vc-downloadRow",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										ref: diagnosticCopyRef,
										type: "button",
										className: "vc-secondary vc-browseButton",
										onClick: () => {
											copyDiagnostic();
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CopyIcon, { size: 15 }), t("settings.diagnosticCopy")]
									})
								}),
								dirty && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									children: t("settings.diagnosticUnsaved")
								}),
								diagnosticNotice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: diagnosticNotice === "copied" ? "vc-successText" : "vc-errorText",
									role: diagnosticNotice === "copied" ? "status" : "alert",
									children: t(diagnosticNotice === "copied" ? "settings.diagnosticCopied" : "settings.diagnosticCopyFailed")
								}),
								diagnosticText !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("textarea", {
									className: "vc-diagnosticText",
									readOnly: true,
									value: diagnosticText,
									rows: Math.min(30, Math.max(12, Math.ceil(diagnosticText.length / 90))),
									"aria-label": t("settings.diagnosticHeading"),
									spellCheck: false
								}),
								diagnosticStale && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									role: "status",
									children: t("settings.diagnosticStale")
								})
							]
						})
					]
				}),
				canBrowse && browseTarget === "modelsRoot" && props.renderFactorySlot?.("directory.browser", {
					open: true,
					busy: false,
					onPicked: handlePicked,
					onCancel: handleBrowseCancel,
					onError: handleBrowseError
				}, { fallback: null }),
				programPickerOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ProgramPicker, {
					t,
					initialPath: draft.cliPath,
					onPick: (path) => {
						setPathNotice(null);
						updateField("cliPath", path);
						setProgramPickerOpen(false);
					},
					onClose: () => setProgramPickerOpen(false)
				})
			] });
		}
		//#endregion
		//#region src/client/shortcuts.ts
		/** Window shortcuts contributed to DSH's editable keyboard command catalog. */
		const DICTATE_DEFAULTS = {
			"desktop:macos": {
				code: "Space",
				modifiers: ["primary", "shift"]
			},
			"desktop:windows": {
				code: "Space",
				modifiers: ["primary", "shift"]
			},
			"desktop:linux": {
				code: "KeyD",
				modifiers: ["primary", "shift"]
			},
			"web:macos": {
				code: "Space",
				modifiers: ["primary", "shift"]
			},
			"web:windows": {
				code: "Space",
				modifiers: ["primary", "shift"]
			}
		};
		const UNDO_DEFAULTS = {
			"desktop:macos": {
				code: "KeyZ",
				modifiers: ["primary", "alt"]
			},
			"desktop:windows": {
				code: "KeyZ",
				modifiers: ["primary", "alt"]
			},
			"desktop:linux": {
				code: "KeyU",
				modifiers: ["primary", "alt"]
			},
			"web:macos": {
				code: "KeyZ",
				modifiers: ["primary", "alt"]
			},
			"web:windows": {
				code: "KeyZ",
				modifiers: ["primary", "alt"]
			}
		};
		function defaultLabel(key) {
			return en[key] ?? key;
		}
		function createDictationKeyTracker() {
			const down = /* @__PURE__ */ new Set();
			return {
				recordDown(code) {
					if (code !== "") down.add(code);
				},
				recordUp(code) {
					down.delete(code);
				},
				mainKeyCode() {
					let main;
					for (const code of down) if (!isModifierKeyCode(code)) main = code;
					return main;
				},
				clearDown() {
					down.clear();
				}
			};
		}
		/** Build the command definitions; exposed for tests and the client entry. */
		function voiceShortcutCommands(labelFor = defaultLabel, tracker) {
			return [{
				id: "voiceCli.toggleDictation",
				label: () => labelFor("shortcut.dictate"),
				aliases: [
					"voice dictation",
					"dictate",
					"microphone",
					"speech to text",
					"transcription"
				],
				defaults: DICTATE_DEFAULTS,
				regions: ["page", "editable"],
				modals: [],
				resolve(context) {
					if (context.modal !== null || context.region === "terminal") return { status: "pass" };
					const control = voiceControlForTarget(context.target);
					if (control === void 0) return { status: "pass" };
					if (control.isPushToTalk?.() === true && typeof control.pressDictation === "function") {
						const mainKeyCode = tracker?.mainKeyCode();
						return {
							status: "handled",
							run: () => {
								control.pressDictation?.(mainKeyCode);
							}
						};
					}
					return {
						status: "handled",
						run: () => {
							control.toggleDictation();
						}
					};
				}
			}, {
				id: "voiceCli.undoLastTranscription",
				label: () => labelFor("shortcut.undo"),
				aliases: [
					"undo dictation",
					"undo transcription",
					"remove transcription"
				],
				defaults: UNDO_DEFAULTS,
				regions: ["page", "editable"],
				modals: [],
				resolve(context) {
					if (context.modal !== null || context.region === "terminal") return { status: "pass" };
					const control = voiceControlForTarget(context.target);
					if (control === void 0) return { status: "pass" };
					if (!control.canUndo()) return {
						status: "blocked",
						reason: labelFor("undoUnavailable")
					};
					return {
						status: "handled",
						run: () => {
							control.undoLastTranscription();
						}
					};
				}
			}];
		}
		/** Register both shortcuts and return one disposer that removes them. */
		function registerVoiceShortcuts(shortcuts, labelFor = defaultLabel) {
			const tracker = createDictationKeyTracker();
			const disposers = [];
			try {
				for (const command of voiceShortcutCommands(labelFor, tracker)) disposers.push(shortcuts.register(command));
			} catch (error) {
				for (const dispose of disposers.reverse()) try {
					dispose();
				} catch {}
				throw error;
			}
			const view = typeof window === "undefined" ? void 0 : window;
			const onKeyDown = (event) => {
				tracker.recordDown(event.code);
			};
			const onKeyUp = (event) => {
				tracker.recordUp(event.code);
				for (const control of allVoiceControls()) control.releaseDictation?.(event.code);
			};
			const onBlur = () => {
				tracker.clearDown();
			};
			view?.addEventListener("keydown", onKeyDown, true);
			view?.addEventListener("keyup", onKeyUp, true);
			view?.addEventListener("blur", onBlur);
			return () => {
				view?.removeEventListener("keydown", onKeyDown, true);
				view?.removeEventListener("keyup", onKeyUp, true);
				view?.removeEventListener("blur", onBlur);
				for (const dispose of disposers) try {
					dispose();
				} catch {}
			};
		}
		/**
		* Open DSH's built-in keyboard shortcuts dialog through the menu-invocation
		* path of its command registry. DSH 0.3.0-rc.4 publishes no service method for
		* opening the dialog, so the registry is optional and feature-detected; a
		* future release without it leaves the inline path hint in place.
		*/
		function openShortcutReference(shortcuts) {
			const registry = shortcuts.registry;
			if (registry === void 0 || typeof registry.invoke !== "function") return false;
			const active = typeof document === "undefined" ? null : document.activeElement;
			const target = typeof Element !== "undefined" && active instanceof Element ? active : null;
			try {
				registry.invoke("shortcuts.open", {
					modal: null,
					region: "page",
					target
				});
				return true;
			} catch {
				return false;
			}
		}
		//#endregion
		//#region src/client/AssistantFinalizationObserver.tsx
		/**
		* Invisible observer mounted beside the composer VoiceButton: it subscribes
		* to the standard `useChat`/`useSession` slot hooks and reports every turn
		* that closes while the conversation window is open to the automatic
		* read-aloud coordinator (see assistant-auto-read.ts for why an observed
		* open→closed transition — and only that — counts as "just finalized").
		*
		* The chat selector returns one small string that changes only when a turn
		* opens or closes, never while tokens stream, so a long conversation costs
		* nothing per streamed chunk beyond the selector's own timeline scan.
		*/
		/** Stable selector: encode the timeline signal as one lifecycle-only string. */
		function chatTurnSignal(snapshot) {
			return encodeAssistantTurnSignal(assistantTurnSignalOf(snapshot.timeline.turns));
		}
		function AssistantFinalizationObserver(props) {
			const { useChat, useSession } = props;
			const sessionKey = props.sessionId ?? "";
			const signal = useChat(chatTurnSignal);
			const openState = useSession((snapshot) => snapshot.openState);
			const trackerRef = (0, react.useRef)(null);
			trackerRef.current ??= new AssistantFinalizationTracker();
			(0, react.useEffect)(() => {
				const tracker = trackerRef.current;
				if (tracker === null) return;
				const finalized = tracker.observe(sessionKey, openState === "open", decodeAssistantTurnSignal(signal));
				for (const turn of finalized) emitAssistantFinalized(sessionKey, turn);
			}, [
				sessionKey,
				openState,
				signal
			]);
			(0, react.useEffect)(() => () => {
				clearAssistantFinalizedForSession(sessionKey);
			}, [sessionKey]);
			return null;
		}
		const TRANSCRIPTION_HISTORY_KEY = "dsh-plugin-voice-cli:transcriptions:v1";
		let memoryEntries = [];
		function defaultStorage() {
			try {
				if (typeof window === "undefined") return void 0;
				return window.localStorage;
			} catch {
				return;
			}
		}
		function sanitize(parsed) {
			if (!Array.isArray(parsed)) return [];
			const entries = [];
			for (const candidate of parsed) {
				if (typeof candidate !== "object" || candidate === null) continue;
				const { text, at } = candidate;
				if (typeof text !== "string" || text.trim() === "") continue;
				if (typeof at !== "number" || !Number.isFinite(at)) continue;
				entries.push({
					text,
					at
				});
				if (entries.length >= 20) break;
			}
			return entries;
		}
		/** Read the stored history, newest first. Storage stays authoritative when it answers; the in-memory copy only covers unavailable storage. */
		function loadHistory(storage = defaultStorage()) {
			if (storage !== void 0) try {
				const raw = storage.getItem(TRANSCRIPTION_HISTORY_KEY);
				memoryEntries = raw !== null ? sanitize(safeParse(raw)) : [];
				return [...memoryEntries];
			} catch {}
			return [...memoryEntries];
		}
		function safeParse(raw) {
			try {
				return JSON.parse(raw);
			} catch {
				return;
			}
		}
		function saveHistory(entries, storage) {
			memoryEntries = [...entries];
			if (storage === void 0) return;
			try {
				storage.setItem(TRANSCRIPTION_HISTORY_KEY, JSON.stringify(memoryEntries));
			} catch {}
		}
		/**
		* Remember one finished transcription. Consecutive duplicates only refresh
		* their date, and the list never grows past the bound.
		*/
		function addToHistory(text, storage = defaultStorage(), now = Date.now()) {
			const trimmed = text.trim();
			const current = loadHistory(storage);
			if (trimmed === "") return current;
			const entry = {
				text: trimmed,
				at: now
			};
			const bounded = (current[0]?.text === trimmed ? [entry, ...current.slice(1)] : [entry, ...current]).slice(0, 20);
			saveHistory(bounded, storage);
			return bounded;
		}
		/** Forget every stored transcription, in storage and in memory alike. */
		function clearHistory(storage = defaultStorage()) {
			memoryEntries = [];
			if (storage === void 0) return;
			try {
				storage.removeItem(TRANSCRIPTION_HISTORY_KEY);
			} catch {}
		}
		//#endregion
		//#region src/client/QuickOptionsPanel.tsx
		/**
		* Quick options popup opened from the composer gear button: immediate
		* speech-model and reading-voice choices on top, the unchanged
		* recent-transcriptions history below, and a link to the full settings page.
		*
		* The choices read the same Host status as the settings page (installed
		* models, effective selections, automatic resolution) and save instantly —
		* these settings are volatile, so a change applies to the next dictation or
		* reading with no restart. Downloading or removing models stays on the full
		* page. While a dictation or a reading is running the caller keeps this
		* popup closed and passes `quickDisabled`, so a choice can never land
		* mid-run; a failed save is reported here, in place, without closing.
		*/
		function formatWhen(at) {
			try {
				return new Date(at).toLocaleString([], {
					dateStyle: "short",
					timeStyle: "short"
				});
			} catch {
				return "";
			}
		}
		function QuickOptionsPanel(props) {
			const { t, entries, copiedIndex, confirmClear, style, panelRef, closeRef, status } = props;
			const baseId = (0, react.useId)();
			const keepFocus = (event) => {
				event.preventDefault();
			};
			const selectsDisabled = props.quickDisabled || props.quickSaving || props.quickLoading || status === null || !status.editable;
			const modelValue = status === null ? "" : modelSelectValue(status.settings.model, status.models);
			const currentModel = status === null || status.modelId === "" ? "" : status.models.find((model) => model.id === status.modelId)?.label ?? status.modelId;
			const explicitModelMissing = status !== null && status.settings.model !== "" && status.models.length > 0 && status.modelId === "";
			const ttsModelValue = status === null ? "" : modelSelectValue(status.settings.ttsModel, status.ttsModels);
			const currentTtsModel = status === null || status.ttsModelId === "" ? "" : status.ttsModels.find((model) => model.id === status.ttsModelId)?.label ?? status.ttsModelId;
			const explicitTtsMissing = status !== null && status.settings.ttsModel !== "" && status.ttsModels.length > 0 && status.ttsModelId === "";
			const ttsVoices = (status === null ? void 0 : status.ttsModels.find((model) => model.id === status.settings.ttsModel) ?? status.ttsModels.find((model) => model.id === status.ttsModelId))?.voices ?? [];
			const ttsVoiceValue = status !== null && status.settings.ttsVoice !== "" && ttsVoices.includes(status.settings.ttsVoice) ? status.settings.ttsVoice : "";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				ref: panelRef,
				className: "vc-historyPanel vc-quickPanel",
				style,
				role: "dialog",
				"aria-label": t("quickOptions"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "vc-historyHead",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "vc-historyTitle",
							children: t("quickOptions")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							ref: closeRef,
							type: "button",
							className: "vc-round vc-historyClose",
							"aria-label": t("dismiss"),
							title: t("dismiss"),
							onMouseDown: keepFocus,
							onClick: props.onClose,
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CloseIcon, { size: 13 })
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "vc-quickSection",
						children: [
							status === null && props.quickLoading && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("p", {
								className: "vc-quickLoading",
								role: "status",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "vc-spinner",
									"aria-hidden": "true"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("settings.loading") })]
							}),
							status === null && props.quickLoadFailed && !props.quickLoading && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "vc-errorText",
								role: "alert",
								children: t("settings.loadError")
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "vc-quickRetry",
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "vc-secondary",
									onMouseDown: keepFocus,
									onClick: props.onRetryStatus,
									children: t("settings.retry")
								})
							})] }),
							status !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-quickField",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
											className: "vc-quickLabel",
											htmlFor: `${baseId}-model`,
											children: t("settings.modelLabel")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											id: `${baseId}-model`,
											className: "vc-select",
											value: modelValue,
											"aria-busy": props.quickSaving || void 0,
											disabled: selectsDisabled || status.models.length === 0,
											onChange: (event) => props.onSpeechModelChange(event.target.value),
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "",
												children: t("settings.modelAuto")
											}), groupModelsByFamily(status.models).map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
												label: group.familyName,
												children: group.models.map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: model.id,
													children: model.label
												}, model.id))
											}, group.family))]
										}),
										explicitModelMissing && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-errorText",
											children: t("quickModelMissing")
										}),
										status.models.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("quickModelNone")
										}),
										status.autoModel && currentModel !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.modelAutoCurrent", { model: currentModel })
										})
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-quickField",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
											className: "vc-quickLabel",
											htmlFor: `${baseId}-tts-model`,
											children: t("settings.readingVoiceLabel")
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
											id: `${baseId}-tts-model`,
											className: "vc-select",
											value: ttsModelValue,
											"aria-busy": props.quickSaving || void 0,
											disabled: selectsDisabled || status.ttsModels.length === 0,
											onChange: (event) => props.onReadingVoiceChange(event.target.value),
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
												value: "",
												children: t("settings.readingVoiceAuto")
											}), groupModelsByFamily(status.ttsModels).map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("optgroup", {
												label: group.familyName,
												children: group.models.map((model) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
													value: model.id,
													children: model.label
												}, model.id))
											}, group.family))]
										}),
										explicitTtsMissing && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-errorText",
											children: t("quickReadingVoiceMissing")
										}),
										status.ttsModels.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("quickReadingVoiceNone")
										}),
										status.ttsAutoModel && currentTtsModel !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
											className: "vc-help",
											children: t("settings.readingVoiceAutoCurrent", { model: currentTtsModel })
										})
									]
								}),
								ttsVoices.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-quickField",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("label", {
										className: "vc-quickLabel",
										htmlFor: `${baseId}-tts-voice`,
										children: t("settings.voiceLabel")
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("select", {
										id: `${baseId}-tts-voice`,
										className: "vc-select",
										value: ttsVoiceValue,
										"aria-busy": props.quickSaving || void 0,
										disabled: selectsDisabled,
										onChange: (event) => props.onTtsVoiceChange(event.target.value),
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: "",
											children: t("settings.voiceAuto")
										}), ttsVoices.map((voice) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("option", {
											value: voice,
											children: voice
										}, voice))]
									})]
								}),
								!status.editable && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									children: t("settings.readOnly")
								}),
								props.quickSaving && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-help",
									role: "status",
									children: t("settings.saving")
								}),
								props.quickSaveErrorKey !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-errorText",
									role: "alert",
									children: t(props.quickSaveErrorKey)
								}),
								props.quickSettingsFailed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-errorText",
									role: "alert",
									children: t("setupManual")
								}),
								props.quickLoadFailed && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
									className: "vc-errorText",
									role: "alert",
									children: t("settings.loadError")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "vc-quickRetry",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-secondary",
										onMouseDown: keepFocus,
										onClick: props.onRetryStatus,
										children: t("settings.retry")
									})
								})] })
							] })
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "vc-quickHistory",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "vc-historyHead",
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "vc-historyTitle",
								children: t("history")
							})
						}), entries.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: "vc-historyEmpty",
							children: t("historyEmpty")
						}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "vc-historyLocal",
								children: t("historyLocal")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
								className: "vc-historyList",
								children: entries.map((entry, index) => {
									const copied = copiedIndex === index;
									return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
										className: "vc-historyItem",
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
											type: "button",
											className: "vc-historyRow",
											"aria-label": t("historyCopy"),
											title: t("historyCopy"),
											"data-copied": copied ? "true" : void 0,
											onMouseDown: keepFocus,
											onClick: () => props.onCopy(entry, index),
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "vc-historyText",
													children: entry.text
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "vc-historyMeta",
													children: copied ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckIcon, { size: 12 }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: t("historyCopied") })] }) : formatWhen(entry.at)
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "vc-historyCopyIcon",
													"aria-hidden": "true",
													children: copied ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckIcon, { size: 14 }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CopyIcon, { size: 14 })
												})
											]
										})
									}, `${entry.at}:${index}`);
								})
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "vc-historyFoot",
								children: confirmClear ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "vc-primary",
									onMouseDown: keepFocus,
									onClick: props.onConfirmClear,
									children: t("historyClearConfirm")
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "vc-secondary",
									onMouseDown: keepFocus,
									onClick: props.onCancelClear,
									children: t("cancel")
								})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "vc-ghost vc-historyClear",
									onMouseDown: keepFocus,
									onClick: props.onRequestClear,
									children: t("historyClear")
								})
							})
						] })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "vc-quickFoot",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "vc-linkAction",
							onMouseDown: keepFocus,
							onClick: props.onOpenFullSettings,
							children: t("quickOpenFullSettings")
						})
					})
				]
			});
		}
		//#endregion
		//#region src/client/recorder.ts
		/**
		* Browser microphone capture and conversion to the canonical 16 kHz mono
		* PCM16 WAV accepted by the Host.
		*/
		var RecorderError = class extends Error {
			kind;
			constructor(kind) {
				super(kind);
				this.name = "RecorderError";
				this.kind = kind;
			}
		};
		/** Encode mono floating point samples as a complete little-endian PCM16 WAV. */
		function encodeWav(samples) {
			const dataLength = samples.length * 2;
			const buffer = new ArrayBuffer(44 + dataLength);
			const bytes = new Uint8Array(buffer);
			const view = new DataView(buffer);
			const text = (offset, value) => {
				for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i);
			};
			text(0, "RIFF");
			view.setUint32(4, 36 + dataLength, true);
			text(8, "WAVE");
			text(12, "fmt ");
			view.setUint32(16, 16, true);
			view.setUint16(20, 1, true);
			view.setUint16(22, 1, true);
			view.setUint32(24, AUDIO_SAMPLE_RATE, true);
			view.setUint32(28, AUDIO_SAMPLE_RATE * 2, true);
			view.setUint16(32, 2, true);
			view.setUint16(34, 16, true);
			text(36, "data");
			view.setUint32(40, dataLength, true);
			for (let i = 0; i < samples.length; i++) {
				const raw = samples[i] ?? 0;
				const clamped = raw > 1 ? 1 : raw < -1 ? -1 : raw;
				view.setInt16(44 + i * 2, Math.round(clamped * (clamped < 0 ? 32768 : 32767)), true);
			}
			return bytes;
		}
		/**
		* Level (RMS, normalized to [-1, 1]) at or above which a frame counts as
		* speech for the automatic silence stop. Deliberately cautious: quiet-room
		* microphone noise after the browser's own noise suppression sits well
		* below this, while even soft speech at a normal distance clears it.
		*/
		const SILENCE_SPEECH_RMS_THRESHOLD = .02;
		/**
		* Decides when a recording has been silent long enough to stop by itself.
		* Pure level/timestamp logic (the recorder feeds it microphone levels), so
		* the behaviour is unit-testable without Web Audio. Speech must accumulate
		* before the stop arms — a click at microphone-open cannot end a recording
		* nobody spoke into — and the silence that stops the recording is measured
		* from the last loud frame, so pauses inside a slow phrase shorter than
		* the configured hangover never cut it.
		*/
		var SilenceStopDetector = class {
			silenceMs;
			thresholdRms;
			minSpeechMs;
			loudMs = 0;
			lastLoudAtMs;
			lastUpdateAtMs;
			constructor(silenceSeconds, thresholdRms = SILENCE_SPEECH_RMS_THRESHOLD, minSpeechMs = 300) {
				this.silenceMs = Math.max(0, silenceSeconds * 1e3);
				this.thresholdRms = thresholdRms;
				this.minSpeechMs = minSpeechMs;
			}
			/** Feed one measured level (RMS) at `nowMs`; true when recording should stop now. */
			update(rms, nowMs) {
				const frameMs = this.lastUpdateAtMs === void 0 ? 0 : Math.max(0, Math.min(nowMs - this.lastUpdateAtMs, 1e3));
				this.lastUpdateAtMs = nowMs;
				if (rms >= this.thresholdRms) {
					this.loudMs += frameMs;
					this.lastLoudAtMs = nowMs;
				}
				return this.loudMs >= this.minSpeechMs && this.lastLoudAtMs !== void 0 && nowMs - this.lastLoudAtMs >= this.silenceMs;
			}
		};
		/**
		* Segmented counterpart of SilenceStopDetector for long toggle-mode
		* dictations with pauses: every hangover expiry after speech flushes the
		* segment spoken so far (the caller transcribes and inserts it while the
		* recording keeps running), and a second consecutive expiry — a full
		* hangover after a flush with no qualifying speech in between — stops
		* the recording. Before the first flush the detector never stops
		* anything, so a recording nobody spoke into (or only clicked into)
		* still runs until its manual or maximum stop, exactly as before.
		*/
		var SegmentedSilenceStopDetector = class {
			silenceMs;
			thresholdRms;
			minSpeechMs;
			loudMs = 0;
			lastLoudAtMs;
			lastUpdateAtMs;
			segmentStartedAtMs;
			flushedSegments = 0;
			stopped = false;
			constructor(silenceSeconds, thresholdRms = SILENCE_SPEECH_RMS_THRESHOLD, minSpeechMs = 300) {
				this.silenceMs = Math.max(0, silenceSeconds * 1e3);
				this.thresholdRms = thresholdRms;
				this.minSpeechMs = minSpeechMs;
			}
			/** Feed one measured level (RMS) at `nowMs` and report what it decides. */
			update(rms, nowMs) {
				if (this.stopped) return { type: "none" };
				const frameMs = this.lastUpdateAtMs === void 0 ? 0 : Math.max(0, Math.min(nowMs - this.lastUpdateAtMs, 1e3));
				this.lastUpdateAtMs = nowMs;
				if (rms >= this.thresholdRms) {
					this.loudMs += frameMs;
					this.lastLoudAtMs = nowMs;
				}
				if (this.loudMs >= this.minSpeechMs && this.lastLoudAtMs !== void 0 && nowMs - this.lastLoudAtMs >= this.silenceMs) {
					const speechEndedAtMs = this.lastLoudAtMs;
					this.loudMs = 0;
					this.lastLoudAtMs = void 0;
					this.segmentStartedAtMs = nowMs;
					this.flushedSegments += 1;
					return {
						type: "flush",
						speechEndedAtMs
					};
				}
				if (this.flushedSegments > 0 && this.loudMs < this.minSpeechMs && nowMs - (this.lastLoudAtMs ?? this.segmentStartedAtMs ?? nowMs) >= this.silenceMs) {
					this.stopped = true;
					return { type: "stop" };
				}
				return { type: "none" };
			}
		};
		/**
		* Sample index at which a flushed segment ends, derived from the decoded
		* samples themselves: the boundary time is converted once on the
		* recording's own clock and then clamped into the decoded buffer, so
		* consecutive segments tile the buffer exactly — every decoded sample is
		* sent once, in order, whatever small clock or codec offset the
		* conversion carries (the boundary sits inside a silence hangover of at
		* least one second, far wider than any such offset).
		*/
		function segmentEndSample(boundaryMs, startedAtMs, totalSamples, fromSample) {
			const estimated = Math.round((boundaryMs - startedAtMs) / 1e3 * AUDIO_SAMPLE_RATE);
			if (!Number.isFinite(estimated)) return fromSample;
			return Math.max(fromSample, Math.min(Math.max(0, Math.floor(totalSamples)), estimated));
		}
		/** Window length (100 ms at 16 kHz) for the apparent-speech scan below. */
		const APPARENT_SPEECH_WINDOW_SAMPLES = 1600;
		/**
		* Whether decoded samples contain anything at speech level: any 100 ms
		* window whose RMS reaches the silence detector's threshold. Used to
		* decide whether the silent tail after a second expiry really holds no
		* speech (so it is dropped) or whether the user resumed talking while
		* the last segments were still being transcribed (so it is kept).
		*/
		function hasApparentSpeech(samples, thresholdRms = SILENCE_SPEECH_RMS_THRESHOLD) {
			for (let start = 0; start < samples.length; start += APPARENT_SPEECH_WINDOW_SAMPLES) {
				const end = Math.min(samples.length, start + APPARENT_SPEECH_WINDOW_SAMPLES);
				if (end - start < APPARENT_SPEECH_WINDOW_SAMPLES / 2) break;
				let sum = 0;
				for (let i = start; i < end; i++) {
					const value = samples[i] ?? 0;
					sum += value * value;
				}
				if (Math.sqrt(sum / (end - start)) >= thresholdRms) return true;
			}
			return false;
		}
		/** RMS level of one analyser frame, normalized so full scale is 1. */
		function rmsLevel(samples, centered) {
			let sum = 0;
			for (let i = 0; i < samples.length; i++) {
				const value = centered ? samples[i] ?? 0 : ((samples[i] ?? 128) - 128) / 128;
				sum += value * value;
			}
			return samples.length === 0 ? 0 : Math.sqrt(sum / samples.length);
		}
		function errorKind(error) {
			const name = typeof error === "object" && error !== null ? error.name : void 0;
			if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") return "permission";
			if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") return "device-missing";
			return "unavailable";
		}
		/** One microphone acquisition; cancel() invalidates pending permission grants. */
		var VoiceRecorder = class {
			stream;
			recorder;
			context;
			chunks = [];
			aborted = false;
			stopping = false;
			releasePromise;
			onInterrupted;
			silenceStopSeconds;
			segmentedSilence;
			onSilenceStop;
			onSilenceSegment;
			onSilenceEmptyStop;
			silenceTimer;
			silenceDetector;
			segmentedDetector;
			silenceFired = false;
			startedAtMsValue;
			levelNodes = [];
			constructor(onInterrupted, options = {}) {
				this.onInterrupted = onInterrupted;
				this.silenceStopSeconds = Math.max(0, options.silenceStopSeconds ?? 0);
				this.segmentedSilence = options.segmentedSilence === true;
				this.onSilenceStop = options.onSilenceStop;
				this.onSilenceSegment = options.onSilenceSegment;
				this.onSilenceEmptyStop = options.onSilenceEmptyStop;
			}
			/**
			* Instant (performance clock) at which the MediaRecorder started, on
			* the same clock as the silence detector's segment boundaries.
			* Undefined before start() succeeds.
			*/
			get startedAtMs() {
				return this.startedAtMsValue;
			}
			async start() {
				if (typeof navigator.mediaDevices?.getUserMedia !== "function" || typeof globalThis.MediaRecorder === "undefined") throw new RecorderError(globalThis.isSecureContext === false ? "insecure" : "unavailable");
				let stream;
				try {
					stream = await navigator.mediaDevices.getUserMedia({
						audio: {
							channelCount: { ideal: 1 },
							echoCancellation: true,
							noiseSuppression: true,
							autoGainControl: true
						},
						video: false
					});
				} catch (error) {
					if (this.aborted) throw new RecorderError("cancelled");
					throw new RecorderError(errorKind(error));
				}
				if (this.aborted) {
					for (const track of stream.getTracks()) track.stop();
					throw new RecorderError("cancelled");
				}
				this.stream = stream;
				try {
					const AudioContextCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
					if (AudioContextCtor === void 0) throw new RecorderError("unavailable");
					const context = new AudioContextCtor();
					this.context = context;
					if (context.state === "suspended") context.resume().catch(() => void 0);
					const recorder = new MediaRecorder(stream);
					this.recorder = recorder;
					recorder.ondataavailable = (event) => {
						if (!this.aborted && event.data.size > 0) this.chunks.push(event.data);
					};
					recorder.onerror = () => {
						if (!this.aborted && !this.stopping) this.onInterrupted?.();
					};
					for (const track of stream.getAudioTracks()) track.addEventListener("ended", () => {
						if (!this.aborted && !this.stopping) this.onInterrupted?.();
					}, { once: true });
					if (this.aborted) throw new RecorderError("cancelled");
					recorder.start();
					this.startedAtMsValue = performance.now();
					this.startSilenceMonitor();
				} catch (error) {
					await this.release();
					if (error instanceof RecorderError) throw error;
					throw new RecorderError("unavailable");
				}
			}
			/** Stop recording, resample to 16 kHz mono, and encode a WAV Blob. */
			async stop(maxDurationSeconds) {
				const wav = encodeWav(await this.stopAndDecode(maxDurationSeconds));
				return new Blob([wav], { type: "audio/wav" });
			}
			/**
			* Stop recording and return the resampled 16 kHz mono samples (the
			* segmented-dictation counterpart of stop(): the caller slices its
			* final segment out of these samples instead of encoding them whole).
			*/
			async stopSamples(maxDurationSeconds) {
				return this.stopAndDecode(maxDurationSeconds);
			}
			async stopAndDecode(maxDurationSeconds) {
				const recorder = this.recorder;
				const context = this.context;
				if (recorder === void 0 || context === void 0 || recorder.state !== "recording") {
					await this.release();
					throw new RecorderError("empty");
				}
				this.stopping = true;
				try {
					const blob = await new Promise((resolve, reject) => {
						const onStop = () => {
							recorder.removeEventListener("error", onError);
							resolve(new Blob(this.chunks, { type: recorder.mimeType || "audio/webm" }));
						};
						const onError = () => {
							recorder.removeEventListener("stop", onStop);
							reject(new RecorderError("interrupted"));
						};
						recorder.addEventListener("stop", onStop, { once: true });
						recorder.addEventListener("error", onError, { once: true });
						try {
							recorder.stop();
						} catch {
							recorder.removeEventListener("stop", onStop);
							recorder.removeEventListener("error", onError);
							reject(new RecorderError("empty"));
						}
					});
					if (this.aborted) throw new RecorderError("cancelled");
					if (blob.size === 0) throw new RecorderError("empty");
					const samples = await this.decodeChunks([blob], maxDurationSeconds, context);
					if (this.aborted) throw new RecorderError("cancelled");
					return samples;
				} finally {
					await this.release();
				}
			}
			/**
			* Decode everything captured so far (resampled to 16 kHz mono) WITHOUT
			* stopping the recording: the encoder is flushed via requestData() and
			* the chunks collected up to that instant are decoded as a snapshot,
			* while capture continues untouched — no speech is lost while a flushed
			* segment is transcribed in the background. The snapshot is always a
			* prefix of the final recording, so sample boundaries computed from it
			* stay aligned with the stopped recording's samples.
			*/
			async snapshotSamples(maxDurationSeconds) {
				const recorder = this.recorder;
				const context = this.context;
				if (recorder === void 0 || context === void 0 || recorder.state !== "recording" || this.stopping) throw new RecorderError(this.aborted ? "cancelled" : "empty");
				await this.flushPendingData();
				if (this.aborted) throw new RecorderError("cancelled");
				if (recorder.state !== "recording") throw new RecorderError("empty");
				const snapshot = [...this.chunks];
				if (snapshot.length === 0) throw new RecorderError("empty");
				const blob = new Blob(snapshot, { type: recorder.mimeType || "audio/webm" });
				return this.decodeChunks([blob], maxDurationSeconds, context);
			}
			/** Ask the MediaRecorder to flush its buffered audio into a chunk, briefly. */
			flushPendingData() {
				const recorder = this.recorder;
				if (recorder === void 0 || typeof recorder.requestData !== "function") return Promise.resolve();
				return new Promise((resolve) => {
					let settled = false;
					let timer;
					const finish = () => {
						if (settled) return;
						settled = true;
						if (timer !== void 0) clearTimeout(timer);
						recorder.removeEventListener("dataavailable", finish);
						resolve();
					};
					recorder.addEventListener("dataavailable", finish);
					timer = setTimeout(finish, 750);
					try {
						recorder.requestData();
					} catch {
						finish();
					}
				});
			}
			/** Decode and resample captured chunks to 16 kHz mono samples. */
			async decodeChunks(blobs, maxDurationSeconds, context) {
				let decoded;
				try {
					const blob = blobs.length === 1 ? blobs[0] : new Blob(blobs);
					decoded = await context.decodeAudioData(await blob.arrayBuffer());
				} catch {
					throw new RecorderError("decode");
				}
				if (this.aborted) throw new RecorderError("cancelled");
				try {
					const frames = Math.max(1, Math.floor(Math.min(decoded.duration, maxDurationSeconds) * AUDIO_SAMPLE_RATE));
					const OfflineCtor = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
					if (OfflineCtor === void 0) throw new Error("OfflineAudioContext unavailable");
					const offline = new OfflineCtor(1, frames, AUDIO_SAMPLE_RATE);
					const source = offline.createBufferSource();
					source.buffer = decoded;
					source.connect(offline.destination);
					source.start();
					return (await offline.startRendering()).getChannelData(0);
				} catch {
					throw new RecorderError("decode");
				}
			}
			/**
			* Watch the microphone level and fire onSilenceStop once speech has been
			* followed by the configured stretch of silence. Monitoring is a
			* best-effort extra: when the platform cannot provide an analyser the
			* recording simply keeps its manual stops. The tap is muted (gain 0), so
			* listening never plays the microphone back.
			*
			* In segmented mode the expiries instead report flushed segments (with
			* their last loud instant) and, after a second consecutive expiry
			* without speech, the final stop; the recording keeps running between
			* segments.
			*/
			startSilenceMonitor() {
				const segmented = this.segmentedSilence && (this.onSilenceSegment !== void 0 || this.onSilenceEmptyStop !== void 0);
				if (this.silenceStopSeconds <= 0) return;
				if (!segmented && this.onSilenceStop === void 0) return;
				if (segmented && this.onSilenceSegment === void 0 && this.onSilenceEmptyStop === void 0) return;
				const context = this.context;
				const stream = this.stream;
				if (context === void 0 || stream === void 0) return;
				if (typeof context.createAnalyser !== "function" || typeof context.createMediaStreamSource !== "function") return;
				try {
					const source = context.createMediaStreamSource(stream);
					const analyser = context.createAnalyser();
					analyser.fftSize = 2048;
					const mute = context.createGain();
					mute.gain.value = 0;
					source.connect(analyser);
					analyser.connect(mute);
					mute.connect(context.destination);
					this.levelNodes = [
						source,
						analyser,
						mute
					];
					this.segmentedDetector = segmented ? new SegmentedSilenceStopDetector(this.silenceStopSeconds) : void 0;
					this.silenceDetector = segmented ? void 0 : new SilenceStopDetector(this.silenceStopSeconds);
					const floatSamples = typeof analyser.getFloatTimeDomainData === "function" ? new Float32Array(analyser.fftSize) : void 0;
					const byteSamples = floatSamples === void 0 ? new Uint8Array(analyser.fftSize) : void 0;
					this.silenceTimer = setInterval(() => {
						if (this.aborted || this.stopping || this.silenceFired) return;
						if (this.segmentedDetector === void 0 && this.silenceDetector === void 0) return;
						let rms;
						if (floatSamples !== void 0) {
							analyser.getFloatTimeDomainData(floatSamples);
							rms = rmsLevel(floatSamples, true);
						} else if (byteSamples !== void 0) {
							analyser.getByteTimeDomainData(byteSamples);
							rms = rmsLevel(byteSamples, false);
						} else return;
						if (this.segmentedDetector !== void 0) {
							const event = this.segmentedDetector.update(rms, performance.now());
							if (event.type === "flush") this.onSilenceSegment?.({ speechEndedAtMs: event.speechEndedAtMs });
							else if (event.type === "stop") {
								this.silenceFired = true;
								this.onSilenceEmptyStop?.();
							}
							return;
						}
						if (this.silenceDetector?.update(rms, performance.now())) {
							this.silenceFired = true;
							this.onSilenceStop?.();
						}
					}, 100);
				} catch {
					this.stopSilenceMonitor();
				}
			}
			stopSilenceMonitor() {
				if (this.silenceTimer !== void 0) {
					clearInterval(this.silenceTimer);
					this.silenceTimer = void 0;
				}
				for (const node of this.levelNodes) try {
					node.disconnect();
				} catch {}
				this.levelNodes = [];
				this.silenceDetector = void 0;
				this.segmentedDetector = void 0;
			}
			/** Stop tracks, close the audio context, and ignore late permission grants. */
			cancel() {
				return this.release();
			}
			release() {
				if (this.releasePromise !== void 0) return this.releasePromise;
				this.aborted = true;
				this.stopping = true;
				this.stopSilenceMonitor();
				const recorder = this.recorder;
				this.recorder = void 0;
				if (recorder !== void 0 && recorder.state === "recording") try {
					recorder.stop();
				} catch {}
				if (this.stream !== void 0) {
					for (const track of this.stream.getTracks()) try {
						track.stop();
					} catch {}
					this.stream = void 0;
				}
				const context = this.context;
				this.context = void 0;
				this.releasePromise = context === void 0 ? Promise.resolve() : context.close().then(() => void 0, () => void 0);
				return this.releasePromise;
			}
		};
		//#endregion
		//#region src/client/VoiceButton.tsx
		/** Composer microphone activity: dictation, draft insertion, and undo of the last transcript. */
		function fallbackTranslate(key) {
			return key;
		}
		function formatElapsed(seconds) {
			const safe = Math.max(0, Math.floor(seconds));
			return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
		}
		/** Seconds of recording left at which the counter switches to its warning style. */
		const ENDING_SOON_SECONDS = 10;
		function recorderFeedback(error) {
			if (error instanceof RecorderError) switch (error.kind) {
				case "permission": return {
					key: "permission",
					tone: "error",
					action: "retry"
				};
				case "device-missing": return {
					key: "noDevice",
					tone: "error",
					action: "retry"
				};
				case "insecure": return {
					key: "insecure",
					tone: "error",
					action: "retry"
				};
				case "decode": return {
					key: "decodeFailed",
					tone: "error",
					action: "retry"
				};
				case "interrupted": return {
					key: "interrupted",
					tone: "error",
					action: "retry"
				};
				default: return {
					key: "captureFailed",
					tone: "error",
					action: "retry"
				};
			}
			return {
				key: "captureFailed",
				tone: "error",
				action: "retry"
			};
		}
		function transcriptionFeedback(code, context = {
			minutes: 120 / 60,
			longAudio: false
		}) {
			switch (code) {
				case "model-missing": return {
					key: "modelMissing",
					tone: "error",
					action: "settings"
				};
				case "backend-unavailable": return {
					key: "backendMissing",
					tone: "error",
					action: "settings"
				};
				case "not-configured":
				case "cli-missing":
				case "cli-failed":
				case "catalog-missing":
				case "config-unavailable":
					if (code === "cli-failed" && context.longAudio) return {
						key: "failedLong",
						tone: "error",
						action: "settings"
					};
					return {
						key: "setupNeeded",
						tone: "error",
						action: "settings"
					};
				case "empty":
					if (context.longAudio) return {
						key: "failedLong",
						tone: "error",
						action: "settings"
					};
					return {
						key: "empty",
						tone: "error",
						action: "retry"
					};
				case "audio-too-long":
				case "request-too-large": return {
					key: "tooLong",
					tone: "error",
					action: "retry",
					params: { minutes: context.minutes }
				};
				case "timeout": return {
					key: "timeout",
					tone: "error",
					action: "retry"
				};
				case "busy": return {
					key: "busy",
					tone: "error",
					action: "retry"
				};
				case "invalid-audio": return {
					key: "decodeFailed",
					tone: "error",
					action: "retry"
				};
				case "network": return {
					key: "noConnection",
					tone: "error",
					action: "retry"
				};
				default: return {
					key: "failed",
					tone: "error",
					action: "retry"
				};
			}
		}
		function listenFeedback(code) {
			switch (code) {
				case "model-missing": return {
					key: "listenNoModel",
					tone: "error",
					action: "settings"
				};
				case "not-configured":
				case "cli-missing":
				case "catalog-missing":
				case "backend-unavailable":
				case "config-unavailable": return {
					key: "listenSetupNeeded",
					tone: "error",
					action: "settings"
				};
				case "text-too-long": return {
					key: "listenTooLong",
					tone: "error",
					action: "none"
				};
				case "timeout": return {
					key: "listenTimeout",
					tone: "error",
					action: "none"
				};
				case "network":
				case "forbidden": return {
					key: "noConnection",
					tone: "error",
					action: "none"
				};
				default: return {
					key: "listenFailed",
					tone: "error",
					action: "none"
				};
			}
		}
		/**
		* Slot entry wrapper: session-scope slots receive the standard useInput hook
		* from DSH; keep hook order stable while still letting component tests omit it.
		*/
		function VoiceButton(props) {
			const useInput = props.useInput;
			if (typeof useInput === "function") return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(VoiceButtonLive, {
				...props,
				useInput
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(VoiceButtonView, { ...props });
		}
		function VoiceButtonLive(props) {
			const liveDraftRevision = props.useInput((state) => state.draftRev);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [typeof props.useChat === "function" && typeof props.useSession === "function" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AssistantFinalizationObserver, {
				sessionId: props.sessionId,
				useChat: props.useChat,
				useSession: props.useSession
			}) : null, /* @__PURE__ */ (0, react_jsx_runtime.jsx)(VoiceButtonView, {
				...props,
				liveDraftRevision
			})] });
		}
		function VoiceButtonView(props) {
			const { sessionId, inputActions, locked = false, onActiveChange, openSettings, liveDraftRevision } = props;
			const t = typeof props.t === "function" ? props.t : fallbackTranslate;
			const [phase, setPhase] = (0, react.useState)("idle");
			const [feedback, setFeedback] = (0, react.useState)(null);
			const [pending, setPending] = (0, react.useState)(void 0);
			const [elapsed, setElapsed] = (0, react.useState)(0);
			const [limitSeconds, setLimitSeconds] = (0, react.useState)(120);
			const [lastUndo, setLastUndo] = (0, react.useState)(null);
			const [announcement, setAnnouncement] = (0, react.useState)("");
			const [optionsOpen, setOptionsOpen] = (0, react.useState)(false);
			const [historyEntries, setHistoryEntries] = (0, react.useState)([]);
			const [copiedIndex, setCopiedIndex] = (0, react.useState)(null);
			const [confirmClear, setConfirmClear] = (0, react.useState)(false);
			const [optionsPos, setOptionsPos] = (0, react.useState)({
				left: 8,
				bottom: 8
			});
			const [quickStatus, setQuickStatus] = (0, react.useState)(null);
			const [quickLoading, setQuickLoading] = (0, react.useState)(false);
			const [quickLoadFailed, setQuickLoadFailed] = (0, react.useState)(false);
			const [quickSaving, setQuickSaving] = (0, react.useState)(false);
			const [quickSaveErrorKey, setQuickSaveErrorKey] = (0, react.useState)(null);
			const [quickSettingsFailed, setQuickSettingsFailed] = (0, react.useState)(false);
			const [readAloudScope, setReadAloudScope] = (0, react.useState)("both");
			const [, setDraftTick] = (0, react.useState)(0);
			const generation = (0, react.useRef)(0);
			const rootRef = (0, react.useRef)(null);
			const editorRef = (0, react.useRef)(null);
			const recorderRef = (0, react.useRef)(void 0);
			const abortRef = (0, react.useRef)(void 0);
			const spanRef = (0, react.useRef)(void 0);
			const pendingRef = (0, react.useRef)(void 0);
			const lastUndoRef = (0, react.useRef)(null);
			const timerRef = (0, react.useRef)(void 0);
			const autoStopRef = (0, react.useRef)(void 0);
			const maxDurationRef = (0, react.useRef)(120);
			const optionsBtnRef = (0, react.useRef)(null);
			const optionsPanelRef = (0, react.useRef)(null);
			const optionsCloseRef = (0, react.useRef)(null);
			const copiedTimerRef = (0, react.useRef)(void 0);
			const optionsViaKeyboardRef = (0, react.useRef)(false);
			const quickGenerationRef = (0, react.useRef)(0);
			const dictationModeRef = (0, react.useRef)("toggle");
			const autoReadAfterInsertRef = (0, react.useRef)(false);
			const pushToTalkRef = (0, react.useRef)(false);
			const pushToTalkMainKeyRef = (0, react.useRef)(void 0);
			const pushToTalkReleasedRef = (0, react.useRef)(false);
			const shortcutStartedRef = (0, react.useRef)(false);
			const segmentedRef = (0, react.useRef)(false);
			const segmentStartSampleRef = (0, react.useRef)(0);
			const segmentQueueRef = (0, react.useRef)([]);
			const segmentProcessingRef = (0, react.useRef)(0);
			const segmentPumpPromiseRef = (0, react.useRef)(void 0);
			const segmentFinalizingRef = (0, react.useRef)(false);
			const segmentBlockedRef = (0, react.useRef)(null);
			const segmentHeldRef = (0, react.useRef)([]);
			const segmentInsertedRef = (0, react.useRef)(0);
			const segmentInsertedTextsRef = (0, react.useRef)([]);
			const segmentStartSpanUsedRef = (0, react.useRef)(false);
			const [listenPhase, setListenPhase] = (0, react.useState)("idle");
			const listenGenerationRef = (0, react.useRef)(0);
			const listenAbortRef = (0, react.useRef)(void 0);
			const stopPlaybackRef = (0, react.useRef)(void 0);
			const listenKeyRef = (0, react.useRef)(void 0);
			listenKeyRef.current ??= createReadingKey("composer");
			const clearTimers = (0, react.useCallback)(() => {
				if (timerRef.current !== void 0) {
					clearInterval(timerRef.current);
					timerRef.current = void 0;
				}
				if (autoStopRef.current !== void 0) {
					clearTimeout(autoStopRef.current);
					autoStopRef.current = void 0;
				}
			}, []);
			const stopListening = (0, react.useCallback)(() => {
				listenGenerationRef.current += 1;
				listenAbortRef.current?.abort();
				listenAbortRef.current = void 0;
				stopPlaybackRef.current?.();
				stopPlaybackRef.current = void 0;
				releaseAssistantReading(listenKeyRef.current);
				setListenPhase("idle");
			}, []);
			const releaseResources = (0, react.useCallback)(() => {
				clearTimers();
				const recorder = recorderRef.current;
				recorderRef.current = void 0;
				if (recorder !== void 0) recorder.cancel();
				const abort = abortRef.current;
				abortRef.current = void 0;
				abort?.abort();
				stopListening();
			}, [clearTimers, stopListening]);
			const cancelActive = (0, react.useCallback)(() => {
				generation.current += 1;
				releaseResources();
			}, [releaseResources]);
			const clearPushToTalk = (0, react.useCallback)(() => {
				pushToTalkRef.current = false;
				pushToTalkMainKeyRef.current = void 0;
				pushToTalkReleasedRef.current = false;
				shortcutStartedRef.current = false;
			}, []);
			/** Forget every piece of segmented-run state (queue, held texts, counters). */
			const clearSegmentState = (0, react.useCallback)(() => {
				segmentedRef.current = false;
				segmentStartSampleRef.current = 0;
				segmentQueueRef.current = [];
				segmentProcessingRef.current = 0;
				segmentPumpPromiseRef.current = void 0;
				segmentFinalizingRef.current = false;
				segmentBlockedRef.current = null;
				segmentHeldRef.current = [];
				segmentInsertedRef.current = 0;
				segmentInsertedTextsRef.current = [];
				segmentStartSpanUsedRef.current = false;
			}, []);
			const resetToIdle = (0, react.useCallback)(() => {
				cancelActive();
				clearPushToTalk();
				clearSegmentState();
				pendingRef.current = void 0;
				spanRef.current = void 0;
				setPending(void 0);
				setFeedback(null);
				setElapsed(0);
				quickGenerationRef.current += 1;
				setOptionsOpen(false);
				setConfirmClear(false);
				setPhase("idle");
			}, [
				cancelActive,
				clearPushToTalk,
				clearSegmentState
			]);
			const showFeedback = (0, react.useCallback)((next) => {
				cancelActive();
				clearPushToTalk();
				clearSegmentState();
				quickGenerationRef.current += 1;
				setOptionsOpen(false);
				setConfirmClear(false);
				setPending(void 0);
				pendingRef.current = void 0;
				setElapsed(0);
				setFeedback(next);
				setPhase("feedback");
			}, [
				cancelActive,
				clearPushToTalk,
				clearSegmentState
			]);
			const captureSpan = (0, react.useCallback)(() => {
				try {
					return inputActions.captureInsertion();
				} catch {
					return;
				}
			}, [inputActions]);
			const captureRevision = (0, react.useCallback)(() => {
				const span = captureSpan();
				if (typeof span !== "object" || span === null) return void 0;
				const revision = span.draftRev;
				return typeof revision === "number" && Number.isFinite(revision) ? revision : void 0;
			}, [captureSpan]);
			/**
			* Widen a collapsed captured caret to the draft selection it sits on, when
			* the host handed back only the caret. A span that already covers the
			* selection (or disagrees with the live selection) passes through as-is,
			* so dictating over a selection replaces it in one undoable edit while
			* every other insertion keeps the captured-caret behavior.
			*/
			const resolveInsertionSpan = (0, react.useCallback)((captured, editor) => {
				if (typeof captured !== "object" || captured === null) return captured;
				const span = captured;
				if (typeof span.start !== "number" || typeof span.end !== "number" || typeof span.draftRev !== "number") return captured;
				if (span.start !== span.end) return captured;
				if (editor === null) return captured;
				const selected = editorSelectionRange(editor);
				if (selected === null) return captured;
				if (selected.end !== span.start && selected.start !== span.start) return captured;
				return {
					start: selected.start,
					end: selected.end,
					draftRev: span.draftRev
				};
			}, []);
			const locateEditor = (0, react.useCallback)(() => {
				const known = editorRef.current;
				if (known !== null && known.isConnected) return known;
				const found = findDraftEditor(rootRef.current);
				editorRef.current = found;
				return found;
			}, []);
			const clearUndo = (0, react.useCallback)(() => {
				lastUndoRef.current = null;
				setLastUndo(null);
			}, []);
			const rememberUndo = (0, react.useCallback)((text, revision) => {
				const next = {
					text,
					revision
				};
				lastUndoRef.current = next;
				setLastUndo(next);
			}, []);
			/**
			* Read the current draft aloud with the selected local reading voice.
			* The text is synthesized by the Host (local audio.cpp CLI) and played
			* from a local object URL; nothing is sent to any cloud service. An
			* empty draft, a missing program, or a missing reading voice explains
			* the prerequisite in place instead of failing silently.
			*/
			const listenToDraft = (0, react.useCallback)(async () => {
				if (locked || phase !== "idle") return;
				quickGenerationRef.current += 1;
				setOptionsOpen(false);
				setConfirmClear(false);
				stopCurrentPlayback();
				stopPlaybackRef.current = void 0;
				const run = ++listenGenerationRef.current;
				forceClaimAssistantReading(listenKeyRef.current);
				const text = draftTextOf(locateEditor());
				if (text === "") {
					showFeedback({
						key: "listenEmpty",
						tone: "info",
						action: "none"
					});
					return;
				}
				setListenPhase("synthesizing");
				const abort = new AbortController();
				listenAbortRef.current = abort;
				try {
					const status = await fetchStatus(false, abort.signal);
					if (run !== listenGenerationRef.current) return;
					if (status.cli.state !== "ready") {
						showFeedback({
							key: "listenSetupNeeded",
							tone: "error",
							action: "settings"
						});
						return;
					}
					if (status.ttsModelId === "") {
						showFeedback({
							key: "listenNoModel",
							tone: "error",
							action: "settings"
						});
						return;
					}
					const blob = await speakText(text, abort.signal);
					if (run !== listenGenerationRef.current) return;
					listenAbortRef.current = void 0;
					stopPlaybackRef.current = playAudioBlob(blob, {
						onStopped: () => {
							if (run === listenGenerationRef.current) {
								releaseAssistantReading(listenKeyRef.current);
								setListenPhase("idle");
							}
						},
						onError: () => {
							if (run !== listenGenerationRef.current) return;
							releaseAssistantReading(listenKeyRef.current);
							setListenPhase("idle");
							showFeedback({
								key: "listenFailed",
								tone: "error",
								action: "none"
							});
						}
					});
					if (run !== listenGenerationRef.current) {
						stopPlaybackRef.current?.();
						stopPlaybackRef.current = void 0;
						return;
					}
					setListenPhase("playing");
				} catch (error) {
					if (run !== listenGenerationRef.current) return;
					listenAbortRef.current = void 0;
					releaseAssistantReading(listenKeyRef.current);
					setListenPhase("idle");
					if (error instanceof DOMException && error.name === "AbortError") return;
					const code = failureCode(error);
					if (code === "cancelled") return;
					showFeedback(listenFeedback(code));
				}
			}, [
				locateEditor,
				locked,
				phase,
				showFeedback
			]);
			/**
			* Read back only the text that was just inserted, in the background of
			* the insertion feedback. The insertion has already succeeded when this
			* runs, so nothing here may delay it or turn its outcome into an error:
			* a missing reading voice or program, an over-long text, and a busy
			* voice stay completely silent, and a synthesis or playback failure
			* only sets the discreet announcement. The shared listen state means a
			* new dictation (or any reset) stops the reading, and clicking Listen
			* elsewhere stops it through the shared player.
			*/
			const readInsertedTranscript = (0, react.useCallback)(async (inserted) => {
				if (!autoReadAfterInsertRef.current) return;
				const text = inserted.trim();
				if (text === "" || text.length > 12e3) return;
				const run = ++listenGenerationRef.current;
				const abort = new AbortController();
				listenAbortRef.current = abort;
				try {
					const status = await fetchStatus(false, abort.signal);
					if (run !== listenGenerationRef.current) return;
					if (normalizeAutoReadAfterInsert(status.settings?.autoReadAfterInsert) !== "on" || normalizeReadAloudScope(status.settings?.readAloudScope) === "assistant" || status.cli.state !== "ready" || status.ttsModelId === "") {
						listenAbortRef.current = void 0;
						return;
					}
					if (!tryClaimAssistantReading(listenKeyRef.current)) {
						listenAbortRef.current = void 0;
						return;
					}
					stopCurrentPlayback();
					stopPlaybackRef.current = void 0;
					setListenPhase("synthesizing");
					const blob = await speakText(text, abort.signal);
					if (run !== listenGenerationRef.current) return;
					listenAbortRef.current = void 0;
					stopPlaybackRef.current = playAudioBlob(blob, {
						onStopped: () => {
							if (run === listenGenerationRef.current) {
								releaseAssistantReading(listenKeyRef.current);
								setListenPhase("idle");
							}
						},
						onError: () => {
							if (run !== listenGenerationRef.current) return;
							releaseAssistantReading(listenKeyRef.current);
							setListenPhase("idle");
							setAnnouncement("autoReadFailed");
						}
					});
					if (run !== listenGenerationRef.current) {
						stopPlaybackRef.current?.();
						stopPlaybackRef.current = void 0;
						return;
					}
					setListenPhase("playing");
				} catch (error) {
					if (run !== listenGenerationRef.current) return;
					listenAbortRef.current = void 0;
					releaseAssistantReading(listenKeyRef.current);
					setListenPhase("idle");
					if (error instanceof DOMException && error.name === "AbortError") return;
					const code = failureCode(error);
					if (code === "cancelled" || code === "busy") return;
					setAnnouncement("autoReadFailed");
				}
			}, []);
			/**
			* Insert one flushed segment at the freshest draft span (or at the
			* span captured when dictation started, for the very first segment).
			* Success refreshes the per-segment undo offer exactly like a whole
			* dictation insertion; the caller decides what a conflict means (hold
			* the text behind earlier held segments, never insert out of order).
			* The automatic reading is deliberately not started here: while the
			* microphone is live, played-back audio could be captured again — the
			* capture end reads back every segment inserted during the run, once,
			* after the microphone has stopped.
			*/
			const insertSegmentText = (0, react.useCallback)((text, startSpan) => {
				const editor = locateEditor();
				focusDraftEditor(editor);
				const span = startSpan !== void 0 ? startSpan : resolveInsertionSpan(captureSpan(), editor);
				if (!inputActions.insertText(text, span)) return false;
				const nextRevision = captureRevision();
				focusDraftEditor(editor);
				segmentInsertedRef.current += 1;
				segmentInsertedTextsRef.current.push(text);
				rememberUndo(text, nextRevision);
				return true;
			}, [
				captureRevision,
				captureSpan,
				inputActions,
				locateEditor,
				rememberUndo,
				resolveInsertionSpan
			]);
			/** Transcribe one segment WAV through the cancellable shared abort slot. */
			const transcribeSegmentWav = (0, react.useCallback)(async (wav) => {
				const abort = new AbortController();
				abortRef.current = abort;
				try {
					return await transcribeWav(wav, abort.signal);
				} finally {
					if (abortRef.current === abort) abortRef.current = void 0;
				}
			}, []);
			const finishDictation = (0, react.useCallback)(async (expectedRun) => {
				const run = expectedRun ?? generation.current;
				if (run !== generation.current) return;
				const recorder = recorderRef.current;
				if (recorder === void 0) return;
				clearTimers();
				setPhase("transcribing");
				let wav;
				try {
					wav = await recorder.stop(maxDurationRef.current);
				} catch (error) {
					if (run !== generation.current) return;
					recorderRef.current = void 0;
					if (error instanceof RecorderError && (error.kind === "cancelled" || error.kind === "empty")) {
						clearPushToTalk();
						if (error.kind === "empty") showFeedback({
							key: "captureFailed",
							tone: "error",
							action: "retry"
						});
						return;
					}
					showFeedback(recorderFeedback(error));
					return;
				}
				recorderRef.current = void 0;
				if (run !== generation.current) return;
				if (wav.size < 6444) {
					showFeedback({
						key: "tooShort",
						tone: "error",
						action: "retry"
					});
					return;
				}
				const abort = new AbortController();
				abortRef.current = abort;
				try {
					const text = await transcribeWav(wav, abort.signal);
					if (run !== generation.current) return;
					abortRef.current = void 0;
					const trimmed = text.trim();
					if (trimmed === "") {
						showFeedback({
							key: "empty",
							tone: "error",
							action: "retry"
						});
						return;
					}
					setHistoryEntries(addToHistory(trimmed));
					const editor = locateEditor();
					focusDraftEditor(editor);
					if (inputActions.insertText(trimmed, spanRef.current)) {
						const nextRevision = captureRevision();
						focusDraftEditor(editor);
						generation.current += 1;
						spanRef.current = void 0;
						clearPushToTalk();
						rememberUndo(trimmed, nextRevision);
						setAnnouncement("");
						setFeedback(null);
						setPhase("idle");
						readInsertedTranscript(trimmed);
					} else {
						generation.current += 1;
						pendingRef.current = trimmed;
						setPending(trimmed);
						clearPushToTalk();
						setFeedback({
							key: "conflict",
							tone: "info",
							action: "insert"
						});
						setPhase("feedback");
					}
				} catch (error) {
					if (run !== generation.current) return;
					abortRef.current = void 0;
					if (error instanceof DOMException && error.name === "AbortError") return;
					const code = failureCode(error);
					if (code === "cancelled") return;
					showFeedback(transcriptionFeedback(code, {
						minutes: Math.round(maxDurationRef.current / 60),
						longAudio: wav.size > 3840044
					}));
				}
			}, [
				captureRevision,
				clearPushToTalk,
				clearTimers,
				inputActions,
				locateEditor,
				readInsertedTranscript,
				rememberUndo,
				showFeedback
			]);
			/**
			* The segment line: transcribe and insert flushed segments in spoken
			* order while the recording keeps running. Each job decodes a snapshot
			* of everything captured so far and slices its segment out by sample
			* boundaries, so nothing spoken during a background transcription is
			* ever lost. A transcription failure blocks the line (the segment WAV
			* is retained for the final drain's retry) so later segments never
			* overtake it; an insertion conflict holds the text, in order, behind
			* segmentHeldRef until the capture ends and the Insert offer shows.
			*/
			const pumpSegments = (0, react.useCallback)((run) => {
				if (segmentProcessingRef.current !== 0) return;
				segmentProcessingRef.current = run;
				segmentPumpPromiseRef.current = (async () => {
					try {
						while (run === generation.current) {
							if (segmentFinalizingRef.current || segmentBlockedRef.current !== null) break;
							const job = segmentQueueRef.current.shift();
							if (job === void 0) break;
							const recorder = recorderRef.current;
							if (recorder === void 0) {
								segmentQueueRef.current.unshift(job);
								break;
							}
							let samples;
							try {
								samples = await recorder.snapshotSamples(maxDurationRef.current);
							} catch {
								if (run !== generation.current) break;
								segmentQueueRef.current.unshift(job);
								segmentBlockedRef.current = { wav: null };
								break;
							}
							if (run !== generation.current) break;
							const fromSample = segmentStartSampleRef.current;
							const toSample = segmentEndSample(job.speechEndedAtMs, recorder.startedAtMs ?? 0, samples.length, fromSample);
							segmentStartSampleRef.current = toSample;
							if (toSample - fromSample < 3200) continue;
							const wav = new Blob([encodeWav(samples.slice(fromSample, toSample))], { type: "audio/wav" });
							let raw;
							try {
								raw = await transcribeSegmentWav(wav);
							} catch (error) {
								if (run !== generation.current) break;
								if (error instanceof DOMException && error.name === "AbortError") break;
								if (failureCode(error) === "cancelled") break;
								segmentBlockedRef.current = { wav };
								break;
							}
							if (run !== generation.current) break;
							const trimmed = raw.trim();
							if (trimmed === "") continue;
							setHistoryEntries(addToHistory(trimmed));
							if (segmentHeldRef.current.length > 0) {
								segmentHeldRef.current.push(trimmed);
								continue;
							}
							const useStartSpan = !segmentStartSpanUsedRef.current && segmentInsertedRef.current === 0;
							if (useStartSpan) segmentStartSpanUsedRef.current = true;
							if (!insertSegmentText(trimmed, useStartSpan ? spanRef.current : void 0)) segmentHeldRef.current.push(trimmed);
						}
					} finally {
						if (segmentProcessingRef.current === run) segmentProcessingRef.current = 0;
					}
				})();
			}, [insertSegmentText, transcribeSegmentWav]);
			/**
			* End a segmented dictation: stop the capture, retry a blocked segment
			* in its spoken place, drain queued flushes and (unless the silence
			* stop ended the run) the tail since the last boundary, then conclude
			* exactly like a whole dictation — inserted segments stand with their
			* own history entries and undo steps, held texts get the Insert offer,
			* and a persistent transcription failure is reported, never silent.
			*/
			const finalizeSegmentedDictation = (0, react.useCallback)(async (reason, expectedRun) => {
				const run = expectedRun ?? generation.current;
				if (run !== generation.current || segmentFinalizingRef.current) return;
				if (!segmentedRef.current) {
					await finishDictation(run);
					return;
				}
				const recorder = recorderRef.current;
				if (recorder === void 0) return;
				segmentFinalizingRef.current = true;
				await segmentPumpPromiseRef.current?.catch(() => void 0);
				if (run !== generation.current) return;
				clearTimers();
				setPhase("transcribing");
				let samples;
				try {
					samples = await recorder.stopSamples(maxDurationRef.current);
				} catch (error) {
					if (run !== generation.current) return;
					recorderRef.current = void 0;
					if (error instanceof RecorderError && error.kind === "cancelled") {
						clearPushToTalk();
						return;
					}
					if (error instanceof RecorderError && error.kind === "empty" && (segmentInsertedRef.current > 0 || segmentHeldRef.current.length > 0)) {
						const held = [...segmentHeldRef.current];
						const insertedText = segmentInsertedTextsRef.current.join(" ");
						generation.current += 1;
						spanRef.current = void 0;
						clearPushToTalk();
						clearSegmentState();
						if (held.length > 0) {
							const text = held.join(" ");
							pendingRef.current = text;
							setPending(text);
							setFeedback({
								key: "conflict",
								tone: "info",
								action: "insert"
							});
							setPhase("feedback");
						} else {
							setFeedback(null);
							setPhase("idle");
							if (insertedText !== "") readInsertedTranscript(insertedText);
						}
						return;
					}
					showFeedback(error instanceof RecorderError && error.kind === "empty" ? {
						key: "captureFailed",
						tone: "error",
						action: "retry"
					} : recorderFeedback(error));
					return;
				}
				recorderRef.current = void 0;
				if (run !== generation.current) return;
				const startedAtMs = recorder.startedAtMs ?? 0;
				const totalSamples = samples.length;
				let failure = null;
				let lastInsertedText;
				const drainSegment = async (wav) => {
					let raw;
					try {
						raw = await transcribeSegmentWav(wav);
					} catch (error) {
						if (run !== generation.current) return;
						if (error instanceof DOMException && error.name === "AbortError") return;
						const code = failureCode(error);
						if (code === "cancelled") return;
						failure ??= transcriptionFeedback(code, {
							minutes: Math.round(maxDurationRef.current / 60),
							longAudio: wav.size > 3840044
						});
						return;
					}
					if (run !== generation.current) return;
					const trimmed = raw.trim();
					if (trimmed === "") return;
					setHistoryEntries(addToHistory(trimmed));
					if (failure !== null || segmentHeldRef.current.length > 0) {
						segmentHeldRef.current.push(trimmed);
						return;
					}
					const useStartSpan = !segmentStartSpanUsedRef.current && segmentInsertedRef.current === 0;
					if (useStartSpan) segmentStartSpanUsedRef.current = true;
					if (insertSegmentText(trimmed, useStartSpan ? spanRef.current : void 0)) lastInsertedText = trimmed;
					else segmentHeldRef.current.push(trimmed);
				};
				const blocked = segmentBlockedRef.current;
				segmentBlockedRef.current = null;
				if (blocked?.wav != null) await drainSegment(blocked.wav);
				if (run !== generation.current) return;
				for (;;) {
					const job = segmentQueueRef.current.shift();
					if (job === void 0) break;
					const fromSample = segmentStartSampleRef.current;
					const toSample = segmentEndSample(job.speechEndedAtMs, startedAtMs, totalSamples, fromSample);
					segmentStartSampleRef.current = toSample;
					if (toSample - fromSample >= 3200) await drainSegment(new Blob([encodeWav(samples.slice(fromSample, toSample))], { type: "audio/wav" }));
					if (run !== generation.current) return;
				}
				const tail = samples.slice(segmentStartSampleRef.current);
				if (tail.length >= 3200 && (reason !== "empty-stop" || hasApparentSpeech(tail))) await drainSegment(new Blob([encodeWav(tail)], { type: "audio/wav" }));
				if (run !== generation.current) return;
				const held = [...segmentHeldRef.current];
				const insertedCount = segmentInsertedRef.current;
				const lastText = segmentInsertedTextsRef.current.join(" ") || lastInsertedText;
				generation.current += 1;
				spanRef.current = void 0;
				clearPushToTalk();
				clearSegmentState();
				if (failure !== null) {
					showFeedback(failure);
					return;
				}
				if (held.length > 0) {
					const text = held.join(" ");
					pendingRef.current = text;
					setPending(text);
					setFeedback({
						key: "conflict",
						tone: "info",
						action: "insert"
					});
					setPhase("feedback");
					return;
				}
				if (insertedCount === 0) {
					showFeedback(totalSamples < 3200 ? {
						key: "tooShort",
						tone: "error",
						action: "retry"
					} : {
						key: "empty",
						tone: "error",
						action: "retry"
					});
					return;
				}
				setAnnouncement("");
				setFeedback(null);
				setPhase("idle");
				if (lastText !== void 0) readInsertedTranscript(lastText);
			}, [
				clearPushToTalk,
				clearSegmentState,
				clearTimers,
				finishDictation,
				insertSegmentText,
				readInsertedTranscript,
				showFeedback,
				transcribeSegmentWav
			]);
			const beginDictation = (0, react.useCallback)(async () => {
				if (locked) return;
				cancelActive();
				clearSegmentState();
				const run = ++generation.current;
				pendingRef.current = void 0;
				spanRef.current = void 0;
				setPending(void 0);
				setFeedback(null);
				setAnnouncement("");
				setElapsed(0);
				quickGenerationRef.current += 1;
				setOptionsOpen(false);
				setConfirmClear(false);
				setPhase("checking");
				let status;
				try {
					status = await fetchStatus();
				} catch (error) {
					if (run !== generation.current) return;
					const code = failureCode(error);
					showFeedback(code === "network" || code === "forbidden" ? {
						key: "noConnection",
						tone: "error",
						action: "retry"
					} : transcriptionFeedback(code));
					return;
				}
				if (run !== generation.current) return;
				if (!status.ready) {
					showFeedback({
						key: "setupNeeded",
						tone: "error",
						action: "settings"
					});
					return;
				}
				const mode = normalizeDictationMode(status.settings?.dictationMode);
				dictationModeRef.current = mode;
				autoReadAfterInsertRef.current = normalizeAutoReadAfterInsert(status.settings?.autoReadAfterInsert) === "on";
				setReadAloudScope(normalizeReadAloudScope(status.settings?.readAloudScope));
				if (mode === "push-to-talk" && shortcutStartedRef.current) pushToTalkRef.current = true;
				else if (mode === "toggle") pushToTalkRef.current = false;
				maxDurationRef.current = status.maxDurationSeconds > 0 ? status.maxDurationSeconds : 120;
				setLimitSeconds(maxDurationRef.current);
				editorRef.current = findDraftEditor(rootRef.current) ?? (editorRef.current?.isConnected ? editorRef.current : null);
				try {
					spanRef.current = resolveInsertionSpan(inputActions.captureInsertion(), editorRef.current);
				} catch {
					spanRef.current = void 0;
				}
				const silenceStopSeconds = pushToTalkRef.current ? 0 : normalizeSilenceStopSeconds(status.settings?.silenceStopSeconds);
				const segmented = silenceStopSeconds > 0;
				segmentedRef.current = segmented;
				const recorder = new VoiceRecorder(() => {
					if (run !== generation.current) return;
					recorderRef.current = void 0;
					showFeedback({
						key: "interrupted",
						tone: "error",
						action: "retry"
					});
				}, {
					silenceStopSeconds,
					segmentedSilence: segmented,
					onSilenceStop: () => {
						if (run === generation.current) finishDictation(run);
					},
					onSilenceSegment: ({ speechEndedAtMs }) => {
						if (run !== generation.current) return;
						segmentQueueRef.current.push({ speechEndedAtMs });
						pumpSegments(run);
					},
					onSilenceEmptyStop: () => {
						if (run === generation.current) finalizeSegmentedDictation("empty-stop", run);
					}
				});
				recorderRef.current = recorder;
				setPhase("starting");
				try {
					await recorder.start();
				} catch (error) {
					if (run !== generation.current) return;
					recorderRef.current = void 0;
					if (error instanceof RecorderError && error.kind === "cancelled") return;
					showFeedback(recorderFeedback(error));
					return;
				}
				if (run !== generation.current) {
					recorder.cancel();
					return;
				}
				setPhase("recording");
				const startedAt = Date.now();
				timerRef.current = setInterval(() => {
					if (run === generation.current) setElapsed(Math.floor((Date.now() - startedAt) / 1e3));
				}, 250);
				autoStopRef.current = setTimeout(() => {
					if (segmentedRef.current) finalizeSegmentedDictation("max", run);
					else finishDictation(run);
				}, Math.max(1, maxDurationRef.current) * 1e3);
				if (pushToTalkRef.current && pushToTalkReleasedRef.current) {
					pushToTalkReleasedRef.current = false;
					finishDictation(run);
				}
			}, [
				cancelActive,
				clearSegmentState,
				finalizeSegmentedDictation,
				finishDictation,
				inputActions,
				locked,
				pumpSegments,
				resolveInsertionSpan,
				showFeedback
			]);
			const insertPending = (0, react.useCallback)(() => {
				const text = pendingRef.current;
				if (text === void 0) return;
				try {
					const editor = locateEditor();
					const span = resolveInsertionSpan(inputActions.captureInsertion(), editor);
					focusDraftEditor(editor);
					if (inputActions.insertText(text, span)) {
						const nextRevision = captureRevision();
						focusDraftEditor(editor);
						rememberUndo(text, nextRevision);
						setAnnouncement("");
						resetToIdle();
						readInsertedTranscript(text);
					}
				} catch {}
			}, [
				captureRevision,
				inputActions,
				locateEditor,
				readInsertedTranscript,
				rememberUndo,
				resetToIdle,
				resolveInsertionSpan
			]);
			const draftRevision = liveDraftRevision ?? captureRevision();
			const canUndo = !locked && phase === "idle" && lastUndo !== null && (lastUndo.revision === void 0 || draftRevision === void 0 || lastUndo.revision === draftRevision);
			const undoLastTranscription = (0, react.useCallback)(() => {
				const last = lastUndoRef.current;
				if (locked || last === null) return false;
				const captured = captureRevision();
				if (last.revision !== void 0 && (captured !== void 0 && last.revision !== captured || liveDraftRevision !== void 0 && last.revision !== liveDraftRevision)) {
					clearUndo();
					return false;
				}
				const editor = locateEditor();
				if (editor === null) return false;
				focusDraftEditor(editor);
				if (!dispatchEditorUndo(editor)) {
					showFeedback({
						key: "undoFailed",
						tone: "error",
						action: "none"
					});
					return false;
				}
				clearUndo();
				setAnnouncement("undoDone");
				focusDraftEditor(editor);
				return true;
			}, [
				captureRevision,
				clearUndo,
				liveDraftRevision,
				locateEditor,
				locked,
				showFeedback
			]);
			const commandsRef = (0, react.useRef)({
				toggleDictation: () => void 0,
				pressDictation: () => void 0,
				releaseDictation: () => void 0,
				isPushToTalk: () => false,
				undoLastTranscription: () => void 0,
				canUndo: () => false
			});
			commandsRef.current = {
				toggleDictation: () => {
					if (locked) return;
					if (dictationModeRef.current === "push-to-talk") {
						commandsRef.current.pressDictation?.();
						return;
					}
					if (phase === "idle") {
						shortcutStartedRef.current = true;
						beginDictation();
					} else if (phase === "recording") if (segmentedRef.current) finalizeSegmentedDictation("manual");
					else finishDictation();
					else if (phase === "checking" || phase === "starting") resetToIdle();
				},
				pressDictation: (mainKeyCode) => {
					if (locked) return;
					if (phase !== "idle") return;
					pushToTalkRef.current = true;
					pushToTalkMainKeyRef.current = mainKeyCode;
					pushToTalkReleasedRef.current = false;
					shortcutStartedRef.current = true;
					beginDictation();
				},
				releaseDictation: (mainKeyCode) => {
					if (locked || !pushToTalkRef.current) return;
					const main = pushToTalkMainKeyRef.current;
					if (main !== void 0) {
						if (mainKeyCode !== main) return;
					} else if (mainKeyCode !== void 0 && isModifierKeyCode(mainKeyCode)) return;
					if (phase === "recording") finishDictation();
					else if (phase === "checking" || phase === "starting") pushToTalkReleasedRef.current = true;
				},
				isPushToTalk: () => dictationModeRef.current === "push-to-talk",
				undoLastTranscription: () => {
					undoLastTranscription();
				},
				canUndo: () => canUndo
			};
			(0, react.useEffect)(() => {
				const root = rootRef.current;
				if (root === null) return;
				return registerVoiceControl(root, {
					toggleDictation: () => commandsRef.current.toggleDictation(),
					pressDictation: (mainKeyCode) => commandsRef.current.pressDictation?.(mainKeyCode),
					releaseDictation: (mainKeyCode) => commandsRef.current.releaseDictation?.(mainKeyCode),
					isPushToTalk: () => commandsRef.current.isPushToTalk?.() ?? false,
					undoLastTranscription: () => commandsRef.current.undoLastTranscription(),
					canUndo: () => commandsRef.current.canUndo()
				});
			}, []);
			(0, react.useEffect)(() => {
				clearUndo();
				setAnnouncement("");
				editorRef.current = null;
			}, [sessionId, clearUndo]);
			(0, react.useEffect)(() => {
				if (lastUndo === null) return;
				const editor = locateEditor();
				if (editor === null) return;
				const onInput = () => {
					setDraftTick((tick) => tick + 1);
				};
				editor.addEventListener("input", onInput);
				return () => {
					editor.removeEventListener("input", onInput);
				};
			}, [lastUndo, locateEditor]);
			const expanded = phase !== "idle" || listenPhase !== "idle";
			(0, react.useLayoutEffect)(() => {
				onActiveChange?.(expanded);
				return () => {
					onActiveChange?.(false);
				};
			}, [expanded, onActiveChange]);
			(0, react.useEffect)(() => {
				return () => {
					resetToIdle();
				};
			}, [sessionId, resetToIdle]);
			const dictationBusy = phase === "checking" || phase === "starting" || phase === "recording" || phase === "transcribing";
			const dictationBusyRef = (0, react.useRef)(false);
			(0, react.useEffect)(() => {
				const sessionKey = sessionId ?? "";
				const was = dictationBusyRef.current;
				dictationBusyRef.current = dictationBusy;
				setAssistantDictationBusy(sessionKey, dictationBusy);
				if (dictationBusy && !was) notifyAssistantDictationStarted(sessionKey);
			}, [dictationBusy, sessionId]);
			(0, react.useEffect)(() => {
				const sessionKey = sessionId ?? "";
				return () => {
					setAssistantDictationBusy(sessionKey, false);
				};
			}, [sessionId]);
			(0, react.useEffect)(() => {
				if (locked && phase !== "idle") resetToIdle();
				if (locked && listenPhase !== "idle") stopListening();
				if (locked) {
					quickGenerationRef.current += 1;
					setOptionsOpen(false);
					setConfirmClear(false);
				}
			}, [
				locked,
				phase,
				listenPhase,
				resetToIdle,
				stopListening
			]);
			(0, react.useEffect)(() => {
				const controller = new AbortController();
				fetchStatus(false, controller.signal).then((status) => {
					dictationModeRef.current = normalizeDictationMode(status.settings?.dictationMode);
					autoReadAfterInsertRef.current = normalizeAutoReadAfterInsert(status.settings?.autoReadAfterInsert) === "on";
					setReadAloudScope(normalizeReadAloudScope(status.settings?.readAloudScope));
				}).catch(() => void 0);
				return () => {
					controller.abort();
				};
			}, []);
			(0, react.useEffect)(() => {
				if (phase === "idle" && listenPhase === "idle") return;
				const onKeyDown = (event) => {
					if (event.key === "Escape") {
						event.preventDefault();
						resetToIdle();
					}
				};
				document.addEventListener("keydown", onKeyDown);
				return () => {
					document.removeEventListener("keydown", onKeyDown);
				};
			}, [
				phase,
				listenPhase,
				resetToIdle
			]);
			(0, react.useEffect)(() => {
				if (phase !== "recording") return;
				const onBlur = () => {
					if (!pushToTalkRef.current) resetToIdle();
				};
				const onVisibility = () => {
					if (document.hidden && !pushToTalkRef.current) resetToIdle();
				};
				window.addEventListener("blur", onBlur);
				document.addEventListener("visibilitychange", onVisibility);
				return () => {
					window.removeEventListener("blur", onBlur);
					document.removeEventListener("visibilitychange", onVisibility);
				};
			}, [phase, resetToIdle]);
			const openVoiceSettings = (0, react.useCallback)(() => {
				let opened = false;
				try {
					opened = openSettings?.() === true;
				} catch {
					opened = false;
				}
				if (!opened) setFeedback({
					key: "setupManual",
					tone: "error",
					action: "none"
				});
			}, [openSettings]);
			const QUICK_PANEL_WIDTH = 340;
			const loadQuickStatus = (0, react.useCallback)(async () => {
				const run = ++quickGenerationRef.current;
				setQuickLoading(true);
				setQuickLoadFailed(false);
				try {
					const next = await fetchStatus(true);
					if (run !== quickGenerationRef.current) return;
					setQuickStatus(next);
					setReadAloudScope(normalizeReadAloudScope(next.settings?.readAloudScope));
				} catch {
					if (run !== quickGenerationRef.current) return;
					setQuickLoadFailed(true);
				} finally {
					if (run === quickGenerationRef.current) setQuickLoading(false);
				}
			}, []);
			/**
			* Save one quick choice immediately (the settings are volatile) and refresh
			* the status so the selects show the Host-resolved result. A failure is
			* reported inside the popup and keeps the previous choice on screen; the
			* popup stays open either way. Blocked while a dictation, a reading, or
			* another quick save is running.
			*/
			const changeQuickSetting = (0, react.useCallback)(async (patch) => {
				if (locked || phase !== "idle" || listenPhase !== "idle" || quickSaving || quickStatus === null || !quickStatus.editable) return;
				const changed = {};
				for (const [key, value] of Object.entries(patch)) if (value !== void 0 && quickStatus.settings[key] !== value) changed[key] = value;
				if (Object.keys(changed).length === 0) return;
				const run = ++quickGenerationRef.current;
				setQuickSaving(true);
				setQuickSaveErrorKey(null);
				setQuickSettingsFailed(false);
				try {
					await saveSettings(changed);
					try {
						const next = await fetchStatus(true);
						if (run !== quickGenerationRef.current) return;
						setQuickStatus(next);
						setReadAloudScope(normalizeReadAloudScope(next.settings?.readAloudScope));
						setQuickLoadFailed(false);
						setAnnouncement("settings.saved");
					} catch {
						if (run !== quickGenerationRef.current) return;
						setQuickLoadFailed(true);
					}
				} catch (error) {
					if (run !== quickGenerationRef.current) return;
					const code = failureCode(error);
					setQuickSaveErrorKey(code === "download-busy" ? "settings.downloadBusySave" : "quickSaveFailed");
				} finally {
					if (run === quickGenerationRef.current) setQuickSaving(false);
				}
			}, [
				locked,
				listenPhase,
				phase,
				quickSaving,
				quickStatus
			]);
			const changeQuickSpeechModel = (0, react.useCallback)((modelId) => {
				if (quickStatus === null) return;
				changeQuickSetting(speechModelPatch(quickStatus, modelId));
			}, [changeQuickSetting, quickStatus]);
			const changeQuickReadingVoice = (0, react.useCallback)((ttsModelId) => {
				if (quickStatus === null) return;
				changeQuickSetting(readingVoicePatch(quickStatus, ttsModelId));
			}, [changeQuickSetting, quickStatus]);
			const changeQuickTtsVoice = (0, react.useCallback)((voiceId) => {
				changeQuickSetting({ ttsVoice: voiceId });
			}, [changeQuickSetting]);
			const openFullSettingsFromOptions = (0, react.useCallback)(() => {
				let opened = false;
				try {
					opened = openSettings?.() === true;
				} catch {
					opened = false;
				}
				if (!opened) {
					setQuickSettingsFailed(true);
					return;
				}
				quickGenerationRef.current += 1;
				setOptionsOpen(false);
				setConfirmClear(false);
			}, [openSettings]);
			const openOptions = (0, react.useCallback)(() => {
				setHistoryEntries(loadHistory());
				setConfirmClear(false);
				setCopiedIndex(null);
				setQuickSaveErrorKey(null);
				setQuickSettingsFailed(false);
				setQuickStatus(null);
				setQuickLoadFailed(false);
				const button = optionsBtnRef.current;
				if (button !== null) {
					const rect = button.getBoundingClientRect();
					const width = Math.min(QUICK_PANEL_WIDTH, window.innerWidth - 16);
					const left = Math.min(Math.max(rect.right - width, 8), Math.max(8, window.innerWidth - 8 - width));
					const bottom = Math.max(8, window.innerHeight - rect.top + 8);
					setOptionsPos({
						left,
						bottom
					});
				}
				setOptionsOpen(true);
				loadQuickStatus();
			}, [loadQuickStatus]);
			const closeOptions = (0, react.useCallback)(() => {
				quickGenerationRef.current += 1;
				setQuickLoading(false);
				setQuickSaving(false);
				setOptionsOpen(false);
				setConfirmClear(false);
				const editor = locateEditor();
				if (editor !== null) focusDraftEditor(editor);
				else optionsBtnRef.current?.focus();
			}, [locateEditor]);
			const copyHistoryEntry = (0, react.useCallback)(async (entry, index) => {
				if (!await copyTextToClipboard(entry.text)) return;
				setCopiedIndex(index);
				setAnnouncement("historyCopied");
				if (copiedTimerRef.current !== void 0) clearTimeout(copiedTimerRef.current);
				copiedTimerRef.current = setTimeout(() => {
					setCopiedIndex(null);
				}, 1600);
			}, []);
			const confirmClearHistory = (0, react.useCallback)(() => {
				clearHistory();
				setHistoryEntries([]);
				setConfirmClear(false);
				setCopiedIndex(null);
				setAnnouncement("historyCleared");
			}, []);
			(0, react.useEffect)(() => {
				setHistoryEntries(loadHistory());
				return () => {
					if (copiedTimerRef.current !== void 0) clearTimeout(copiedTimerRef.current);
				};
			}, []);
			(0, react.useEffect)(() => {
				if (optionsOpen && optionsViaKeyboardRef.current) optionsCloseRef.current?.focus();
			}, [optionsOpen]);
			(0, react.useEffect)(() => {
				if (!optionsOpen) return;
				const onPointerDown = (event) => {
					const target = event.target;
					if (optionsPanelRef.current?.contains(target) === true) return;
					if (optionsBtnRef.current?.contains(target) === true) return;
					quickGenerationRef.current += 1;
					setQuickLoading(false);
					setOptionsOpen(false);
					setConfirmClear(false);
				};
				const onKeyDown = (event) => {
					if (event.key === "Escape") {
						event.preventDefault();
						closeOptions();
					}
				};
				const onResize = () => {
					quickGenerationRef.current += 1;
					setOptionsOpen(false);
					setConfirmClear(false);
				};
				document.addEventListener("pointerdown", onPointerDown);
				document.addEventListener("keydown", onKeyDown);
				window.addEventListener("resize", onResize);
				return () => {
					document.removeEventListener("pointerdown", onPointerDown);
					document.removeEventListener("keydown", onKeyDown);
					window.removeEventListener("resize", onResize);
				};
			}, [optionsOpen, closeOptions]);
			const keepComposerFocus = (0, react.useCallback)((event) => {
				event.preventDefault();
			}, []);
			const style = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("style", { children: CLIENT_CSS });
			const announcementNode = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
				className: "vc-srOnly",
				role: "status",
				"aria-live": "polite",
				children: announcement === "" ? "" : t(announcement)
			});
			if (phase === "idle" && listenPhase !== "idle") {
				const listenStatus = listenPhase === "synthesizing" ? t("speaking") : t("playing");
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					ref: rootRef,
					className: "vc-root vc-root--expanded",
					"data-voice-cli-control": "",
					children: [
						style,
						announcementNode,
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-activity",
							role: "group",
							"aria-label": listenStatus,
							children: [
								listenPhase === "synthesizing" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "vc-spinner",
									"aria-hidden": "true"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "vc-statusText",
									role: "status",
									children: listenStatus
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "vc-round vc-round--stop",
									"aria-label": t("stopListening"),
									title: t("stopListening"),
									onMouseDown: keepComposerFocus,
									onClick: stopListening,
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StopIcon, { size: 14 })
								})
							]
						})
					]
				});
			}
			if (!expanded) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				ref: rootRef,
				className: "vc-root",
				"data-voice-cli-control": "",
				children: [
					style,
					announcementNode,
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "vc-trigger",
						"aria-label": t("dictate"),
						title: t("dictate"),
						disabled: locked,
						onMouseDown: keepComposerFocus,
						onClick: () => {
							beginDictation();
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(MicrophoneIcon, { size: 18 })
					}),
					readAloudScope !== "assistant" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "vc-trigger",
						"aria-label": t("listen"),
						title: t("listen"),
						disabled: locked,
						onMouseDown: keepComposerFocus,
						onClick: () => {
							listenToDraft();
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SpeakerIcon, { size: 18 })
					}),
					canUndo && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						type: "button",
						className: "vc-trigger vc-undo",
						"data-voice-undo": "true",
						"aria-label": t("undoLast"),
						title: t("undoLast"),
						onMouseDown: keepComposerFocus,
						onClick: () => {
							undoLastTranscription();
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(UndoIcon, { size: 16 })
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
						ref: optionsBtnRef,
						type: "button",
						className: "vc-trigger",
						"aria-label": t("quickOptions"),
						title: t("quickOptions"),
						"aria-expanded": optionsOpen,
						disabled: locked,
						onMouseDown: keepComposerFocus,
						onClick: (event) => {
							optionsViaKeyboardRef.current = event.detail === 0;
							if (optionsOpen) closeOptions();
							else openOptions();
						},
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(GearIcon, { size: 16 })
					}),
					optionsOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(QuickOptionsPanel, {
						t,
						status: quickStatus,
						quickLoading,
						quickLoadFailed,
						quickSaving,
						quickSaveErrorKey,
						quickSettingsFailed,
						quickDisabled: locked || phase !== "idle" || listenPhase !== "idle",
						onSpeechModelChange: changeQuickSpeechModel,
						onReadingVoiceChange: changeQuickReadingVoice,
						onTtsVoiceChange: changeQuickTtsVoice,
						onRetryStatus: () => {
							loadQuickStatus();
						},
						onOpenFullSettings: openFullSettingsFromOptions,
						entries: historyEntries,
						copiedIndex,
						confirmClear,
						style: {
							left: optionsPos.left,
							bottom: optionsPos.bottom
						},
						panelRef: optionsPanelRef,
						closeRef: optionsCloseRef,
						onCopy: (entry, index) => {
							copyHistoryEntry(entry, index);
						},
						onRequestClear: () => {
							setConfirmClear(true);
						},
						onConfirmClear: confirmClearHistory,
						onCancelClear: () => {
							setConfirmClear(false);
						},
						onClose: closeOptions
					})
				]
			});
			const cancelLabel = phase === "feedback" ? pending !== void 0 ? t("discard") : t("dismiss") : phase === "recording" ? t("discard") : t("cancel");
			const cancelButton = /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className: "vc-round",
				"aria-label": cancelLabel,
				title: cancelLabel,
				onMouseDown: keepComposerFocus,
				onClick: resetToIdle,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CloseIcon, { size: 14 })
			});
			if (phase === "recording") {
				const remaining = Math.max(0, limitSeconds - elapsed);
				const endingSoon = remaining <= ENDING_SOON_SECONDS;
				return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
					ref: rootRef,
					className: "vc-root vc-root--expanded",
					"data-voice-cli-control": "",
					children: [
						style,
						announcementNode,
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "vc-activity",
							role: "group",
							"aria-label": t("recording"),
							children: [
								cancelButton,
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "vc-dot",
									"aria-hidden": "true"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "vc-statusText",
									role: "status",
									"data-ending": endingSoon ? "true" : void 0,
									children: `${t("recording")} ${formatElapsed(elapsed)} · ${t("recordingLeft", { time: formatElapsed(remaining) })}`
								}),
								pushToTalkRef.current && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "vc-help",
									children: t("pushToTalkHint")
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
									type: "button",
									className: "vc-round vc-round--stop",
									"aria-label": t("stop"),
									title: t("stop"),
									onMouseDown: keepComposerFocus,
									onClick: () => {
										if (segmentedRef.current) finalizeSegmentedDictation("manual");
										else finishDictation();
									},
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StopIcon, { size: 14 })
								})
							]
						})
					]
				});
			}
			if (phase === "feedback" && feedback !== null) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				ref: rootRef,
				className: "vc-root vc-root--expanded",
				"data-voice-cli-control": "",
				children: [
					style,
					announcementNode,
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "vc-activity",
						"data-feedback": "true",
						role: "group",
						"aria-label": t("dictate"),
						children: [
							cancelButton,
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "vc-message",
								role: feedback.tone === "error" ? "alert" : "status",
								"data-tone": feedback.tone === "error" ? "error" : void 0,
								children: t(feedback.key, feedback.params)
							}),
							feedback.action !== "none" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "vc-feedbackActions",
								children: [
									feedback.action === "settings" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-primary",
										onMouseDown: keepComposerFocus,
										onClick: openVoiceSettings,
										children: t("openSettings")
									}),
									feedback.action === "retry" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-primary",
										onMouseDown: keepComposerFocus,
										onClick: () => {
											beginDictation();
										},
										children: t("retry")
									}),
									feedback.action === "insert" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "vc-primary",
										onMouseDown: keepComposerFocus,
										onClick: insertPending,
										children: t("insert")
									})
								]
							})
						]
					})
				]
			});
			const statusText = phase === "checking" ? t("setupChecking") : phase === "starting" ? t("starting") : t("transcribing");
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
				ref: rootRef,
				className: "vc-root vc-root--expanded",
				"data-voice-cli-control": "",
				children: [
					style,
					announcementNode,
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "vc-activity",
						role: "group",
						"aria-label": statusText,
						children: [
							cancelButton,
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "vc-spinner",
								"aria-hidden": "true"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "vc-statusText",
								role: "status",
								children: statusText
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/client/index.ts
		/**
		* Browser entry for dsh-plugin-voice-cli.
		*
		* Registers the microphone action in the composer toolbar and the plugin's
		* configuration page on its bundle detail view. Both mount through DSH slots,
		* so the shell owns layout, theme and lifecycle.
		*/
		const inject = [
			"slots",
			"locale",
			"shortcuts"
		];
		function activeLocale(ctx) {
			try {
				return ctx.locale.getLocale?.().active ?? ctx.locale.getSnapshot?.().active ?? "en";
			} catch {
				return "en";
			}
		}
		/** Register locale dictionaries, the composer microphone button, and the settings card. */
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, {
				en,
				fr,
				de,
				es,
				ja,
				pt,
				ru,
				zh
			}), "voice-cli: locale dictionaries");
			const labelFor = (key) => {
				try {
					const bound = ctx.locale.bind?.(NS);
					if (typeof bound === "function") return bound(key);
				} catch {}
				return en[key] ?? key;
			};
			ctx.effect(() => registerVoiceShortcuts(ctx.shortcuts, labelFor), "voice-cli: keyboard shortcuts");
			const actions = {
				openSettings: () => {
					const navigation = ctx.get("pluginNavigation");
					if (typeof navigation?.openBundle !== "function") return false;
					navigation.openBundle(PACKAGE_NAME);
					return true;
				},
				openShortcuts: () => openShortcutReference(ctx.shortcuts)
			};
			ctx.slots.inject("conversation.input.activity", () => ctx.slots.register({
				name: "conversation.input.activity",
				locale: NS,
				inject: () => actions
			}, VoiceButton));
			ctx.slots.inject("conversation.chat.assistant-actions", () => ctx.slots.register({
				name: "conversation.chat.assistant-actions",
				id: "listen",
				order: 15,
				locale: NS,
				inject: () => actions
			}, ListenMessageButton));
			ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
				name: "plugins.bundle.config",
				key: PACKAGE_NAME,
				locale: NS,
				inject: () => ({
					getLocaleId: () => activeLocale(ctx),
					openShortcuts: actions.openShortcuts,
					startGuidedSession: (prompt) => {
						try {
							const uiWorkspace = ctx.get("uiWorkspace");
							if (typeof uiWorkspace?.startSession !== "function") return false;
							uiWorkspace.startSession(void 0, {
								prompt,
								whenDraftExists: "append"
							});
							return true;
						} catch {
							return false;
						}
					},
					canBrowseDirectories: () => {
						try {
							const roots = ctx.slots.snapshot?.("factory:directory.browser");
							return Array.isArray(roots) && roots.length > 0;
						} catch {
							return false;
						}
					}
				})
			}, SettingsPage));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map