window.__ModuleLoader__.load({
	id: "dsh-plugin-voice-cli",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region src/protocol.ts
		/**
		* Wire contract shared by the Host plugin and the browser half.
		* This module is intentionally free of Node and browser APIs.
		*/
		const PACKAGE_NAME = "dsh-plugin-voice-cli";
		const API_PREFIX = "/api/voice-cli";
		/** Wire format produced by the browser capture pipeline. */
		const AUDIO_SAMPLE_RATE = 16e3;
		const SETTINGS_KEYS = [
			"cliPath",
			"modelsRoot",
			"model",
			"backend",
			"language",
			"pythonPath",
			"modelManagerPath"
		];
		function isApiError(value) {
			if (typeof value !== "object" || value === null) return false;
			const record = value;
			if (record.ok !== false || typeof record.error !== "object" || record.error === null) return false;
			return typeof record.error.code === "string";
		}
		//#endregion
		//#region src/client/locales.ts
		/** Client locale dictionaries for the composer activity and the settings page. */
		const NS = "voiceCli";
		const en = {
			dictate: "Dictate with Voice CLI",
			starting: "Preparing the microphone…",
			recording: "Recording…",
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
			setupChecking: "Checking voice setup…",
			setupNeeded: "Voice dictation needs a quick setup. Choose the audio.cpp program and an installed speech model in the plugin settings.",
			setupManual: "Open the Plugins page and choose Voice CLI to finish setup.",
			busy: "Another dictation is already running.",
			empty: "No speech was recognized. Try again.",
			tooShort: "That was too short. Hold on a little longer, then stop.",
			tooLong: "That recording was too long. Keep dictations under two minutes.",
			failed: "Transcription failed. Check the voice settings and try again.",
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
			"settings.heading": "Voice dictation",
			"settings.intro": "Turn what you say into editable text in the chat draft using a local audio.cpp model. Nothing is sent to the cloud.",
			"settings.shortcutHint": "Voice CLI shortcuts can be changed under Settings → Keyboard shortcuts.",
			"settings.cliLabel": "audio.cpp program",
			"settings.cliPlaceholder": "Full path to audiocpp_cli.exe",
			"settings.cliHelp": "The audio.cpp command-line program installed on this computer.",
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
			"settings.advanced": "Advanced",
			"settings.pythonLabel": "Python for downloads",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "Optional Python 3 program used only for downloading models.",
			"settings.managerLabel": "Model manager script",
			"settings.managerPlaceholder": "tools/model_manager_v2.py beside the program",
			"settings.managerHelp": "Optional path to audio.cpp’s model_manager_v2.py. Leave empty to use the copy beside the program.",
			"settings.save": "Save settings",
			"settings.saving": "Saving…",
			"settings.saved": "Settings saved.",
			"settings.saveFailed": "Could not save settings. Try again.",
			"settings.downloadBusySave": "A model is downloading. Wait for it to finish before saving.",
			"settings.readOnly": "Settings are read-only in this profile.",
			"settings.cliFound": "Found audio.cpp {version}.",
			"settings.cliMissing": "No audio.cpp program was found at this path.",
			"settings.cliNotConfigured": "Enter the path to the audio.cpp program.",
			"settings.cliError": "The audio.cpp program could not be started. Check the path and try again.",
			"settings.catalogMissing": "The audio.cpp model catalog was not found. Check that model_specs sits beside the program or above the models folder.",
			"settings.backendUnavailable": "The chosen compute backend is not available on this computer.",
			"settings.downloadHeading": "Get a speech model",
			"settings.downloadIntro": "Download a single-file speech-recognition model from audio.cpp’s catalog. Models are saved in the models folder above.",
			"settings.downloadLabel": "Model to download",
			"settings.downloadButton": "Download model",
			"settings.downloading": "Downloading {model}…",
			"settings.downloadingUnknown": "Downloading model…",
			"settings.downloadCancel": "Cancel download",
			"settings.downloadDone": "{model} is ready. Save settings to use it.",
			"settings.downloadFailed": "The model download failed. Check your connection and try again.",
			"settings.downloadAlreadyRunning": "A model is already downloading.",
			"settings.downloadCancelled": "Download cancelled.",
			"settings.downloadNone": "No additional compatible model is listed by this audio.cpp installation.",
			"settings.downloadUnavailableScript": "In-app downloads need audio.cpp’s model_manager_v2.py. Install the full audio.cpp release or set the manager script under Advanced.",
			"settings.downloadUnavailablePython": "In-app downloads need Python 3. Install Python, or set its location under Advanced.",
			"settings.downloadUnavailableCatalog": "Downloads need audio.cpp’s model catalog. Check that the model_specs folder is present beside the program.",
			"settings.loading": "Checking voice setup…",
			"settings.loadError": "Could not load voice settings.",
			"settings.retry": "Retry",
			"settings.ready": "Ready to dictate from the chat composer.",
			"settings.notReady": "Finish setup below to enable dictation.",
			"settings.languageCountOne": "{count} language",
			"settings.languageCountMany": "{count} languages",
			"shortcut.dictate": "Voice CLI: start or stop dictation",
			"shortcut.undo": "Voice CLI: undo last transcription"
		};
		const fr = {
			dictate: "Dicter avec Voice CLI",
			starting: "Préparation du micro…",
			recording: "Enregistrement…",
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
			setupChecking: "Vérification de la configuration vocale…",
			setupNeeded: "La dictée vocale doit être configurée. Choisissez le programme audio.cpp et un modèle vocal installé dans les réglages du plugin.",
			setupManual: "Ouvrez la page Plugins et choisissez Voice CLI pour terminer la configuration.",
			busy: "Une autre dictée est déjà en cours.",
			empty: "Aucune parole n’a été reconnue. Réessayez.",
			tooShort: "C’est trop court. Parlez un peu plus longtemps avant d’arrêter.",
			tooLong: "L’enregistrement est trop long. Limitez la dictée à deux minutes.",
			failed: "La transcription a échoué. Vérifiez les réglages vocaux et réessayez.",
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
			"settings.heading": "Dictée vocale",
			"settings.intro": "Transformez ce que vous dites en texte modifiable dans le brouillon du chat grâce à un modèle audio.cpp local. Rien n’est envoyé dans le cloud.",
			"settings.shortcutHint": "Les raccourcis de Voice CLI se modifient dans Réglages → Raccourcis clavier.",
			"settings.cliLabel": "Programme audio.cpp",
			"settings.cliPlaceholder": "Chemin complet vers audiocpp_cli.exe",
			"settings.cliHelp": "Le programme en ligne de commande audio.cpp installé sur cet ordinateur.",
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
			"settings.advanced": "Options avancées",
			"settings.pythonLabel": "Python pour les téléchargements",
			"settings.pythonPlaceholder": "python",
			"settings.pythonHelp": "Programme Python 3 facultatif utilisé uniquement pour télécharger des modèles.",
			"settings.managerLabel": "Script du gestionnaire de modèles",
			"settings.managerPlaceholder": "tools/model_manager_v2.py à côté du programme",
			"settings.managerHelp": "Chemin facultatif vers model_manager_v2.py d’audio.cpp. Laissez vide pour utiliser la copie à côté du programme.",
			"settings.save": "Enregistrer les réglages",
			"settings.saving": "Enregistrement…",
			"settings.saved": "Réglages enregistrés.",
			"settings.saveFailed": "Impossible d’enregistrer les réglages. Réessayez.",
			"settings.downloadBusySave": "Un modèle est en cours de téléchargement. Attendez la fin avant d’enregistrer.",
			"settings.readOnly": "Les réglages sont en lecture seule dans ce profil.",
			"settings.cliFound": "audio.cpp {version} détecté.",
			"settings.cliMissing": "Aucun programme audio.cpp trouvé à cet emplacement.",
			"settings.cliNotConfigured": "Indiquez le chemin du programme audio.cpp.",
			"settings.cliError": "Le programme audio.cpp n’a pas pu démarrer. Vérifiez le chemin et réessayez.",
			"settings.catalogMissing": "Le catalogue de modèles d’audio.cpp est introuvable. Vérifiez que model_specs se trouve à côté du programme ou au-dessus du dossier des modèles.",
			"settings.backendUnavailable": "Le moteur de calcul choisi n’est pas disponible sur cet ordinateur.",
			"settings.downloadHeading": "Obtenir un modèle vocal",
			"settings.downloadIntro": "Téléchargez un modèle de reconnaissance mono-fichier depuis le catalogue d’audio.cpp. Les modèles sont enregistrés dans le dossier des modèles ci-dessus.",
			"settings.downloadLabel": "Modèle à télécharger",
			"settings.downloadButton": "Télécharger le modèle",
			"settings.downloading": "Téléchargement de {model}…",
			"settings.downloadingUnknown": "Téléchargement du modèle…",
			"settings.downloadCancel": "Annuler le téléchargement",
			"settings.downloadDone": "{model} est prêt. Enregistrez les réglages pour l’utiliser.",
			"settings.downloadFailed": "Le téléchargement du modèle a échoué. Vérifiez votre connexion et réessayez.",
			"settings.downloadAlreadyRunning": "Un modèle est déjà en cours de téléchargement.",
			"settings.downloadCancelled": "Téléchargement annulé.",
			"settings.downloadNone": "Aucun autre modèle compatible n’est proposé par cette installation d’audio.cpp.",
			"settings.downloadUnavailableScript": "Les téléchargements intégrés nécessitent model_manager_v2.py d’audio.cpp. Installez la distribution complète ou indiquez le script dans Options avancées.",
			"settings.downloadUnavailablePython": "Les téléchargements intégrés nécessitent Python 3. Installez Python ou indiquez son emplacement dans Options avancées.",
			"settings.downloadUnavailableCatalog": "Les téléchargements nécessitent le catalogue de modèles d’audio.cpp. Vérifiez que le dossier model_specs est présent à côté du programme.",
			"settings.loading": "Vérification de la configuration vocale…",
			"settings.loadError": "Impossible de charger les réglages vocaux.",
			"settings.retry": "Réessayer",
			"settings.ready": "Prêt à dicter depuis la zone de saisie du chat.",
			"settings.notReady": "Terminez la configuration ci-dessous pour activer la dictée.",
			"settings.languageCountOne": "{count} langue",
			"settings.languageCountMany": "{count} langues",
			"shortcut.dictate": "Voice CLI : démarrer ou arrêter la dictée",
			"shortcut.undo": "Voice CLI : annuler la dernière transcription"
		};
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
		/** Extract a stable failure code from unknown errors thrown by API helpers. */
		function failureCode(error) {
			if (error instanceof ApiFailure) return error.code;
			if (typeof error === "object" && error !== null && typeof error.code === "string") return error.code;
			return "network";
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

.vc-settings { display: flex; flex-direction: column; gap: 16px; margin: 8px 0 18px; padding: 16px 0 14px; border-top: 0.5px solid var(--dsw-alias-border-l1); border-bottom: 0.5px solid var(--dsw-alias-border-l1); font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
.vc-settingsHead { display: flex; flex-direction: column; gap: 4px; }
.vc-settingsTitle { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-settingsIntro { margin: 0; max-width: 68ch; color: var(--dsw-alias-label-secondary); }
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
}
@media (prefers-reduced-motion: reduce) {
  .vc-dot, .vc-spinner, .vc-progressBar[data-indeterminate="true"] { animation: none; }
  .vc-progressBar { transition: none; }
  .vc-trigger, .vc-round, .vc-primary, .vc-secondary, .vc-ghost { transition: none; }
}
`;
		//#endregion
		//#region src/client/SettingsPage.tsx
		/** Bundle configuration page: audio.cpp path, model choice, language, backend, downloads. */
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
				modelManagerPath: settings.modelManagerPath.trim()
			};
		}
		function initialDraft(status) {
			if (status.settings.model !== "" && status.models.length > 0 && status.modelId === "") return {
				...status.settings,
				model: ""
			};
			return status.settings;
		}
		function managerUnavailableKey(reason) {
			switch (reason) {
				case "python-missing": return "settings.downloadUnavailablePython";
				case "no-catalog": return "settings.downloadUnavailableCatalog";
				default: return "settings.downloadUnavailableScript";
			}
		}
		function backendLabel(backend) {
			return backend.deviceName === "" ? backend.label : `${backend.label} (${backend.deviceName})`;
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
			const [downloadId, setDownloadId] = (0, react.useState)("");
			const [downloadBusy, setDownloadBusy] = (0, react.useState)(false);
			const [downloadNotice, setDownloadNotice] = (0, react.useState)(null);
			const previousDownloadState = (0, react.useRef)("idle");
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
					setStatus(next);
					setLoadState("ready");
					setDraft((previous) => preserveDraft && previous !== null ? previous : initialDraft(next));
					setDownloadId((previous) => next.downloads.some((option) => option.id === previous) ? previous : next.downloads[0]?.id ?? "");
					return next;
				} catch (error) {
					if (typeof error === "object" && error !== null && error.name === "AbortError") return void 0;
					if (!preserveDraft) setLoadState("error");
					return;
				}
			}, []);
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
					if (packageId !== "") setDraft((previousDraft) => previousDraft === null ? previousDraft : {
						...previousDraft,
						model: packageId
					});
					setDownloadNotice({
						tone: "ok",
						key: "settings.downloadDone",
						model: modelLabel
					});
				} else if (current === "failed") setDownloadNotice({
					tone: "error",
					key: "settings.downloadFailed"
				});
				else if (current === "cancelled") setDownloadNotice({
					tone: "info",
					key: "settings.downloadCancelled"
				});
			}, [status?.download.state]);
			const normalizedDraft = (0, react.useMemo)(() => draft === null ? null : normalizeSettings(draft), [draft]);
			const dirty = normalizedDraft !== null && status !== null && SETTINGS_KEYS.some((key) => normalizedDraft[key] !== status.settings[key]);
			const draftModel = (0, react.useMemo)(() => {
				if (status === null || draft === null) return void 0;
				if (draft.model !== "") return status.models.find((model) => model.id === draft.model);
				return status.autoModel ? status.models.find((model) => model.id === status.modelId) : void 0;
			}, [status, draft]);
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
			const modelGroups = (0, react.useMemo)(() => {
				if (status === null) return [];
				const groups = /* @__PURE__ */ new Map();
				for (const model of status.models) {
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
			}, [status]);
			const loadAgain = (0, react.useCallback)(() => {
				setLoadState("loading");
				refresh(true, false);
			}, [refresh]);
			const updateField = (0, react.useCallback)((key, value) => {
				setSaveNotice(null);
				setDraft((previous) => {
					if (previous === null) return previous;
					const next = {
						...previous,
						[key]: value
					};
					if (key === "model") {
						const nextModel = value === "" ? status?.autoModel ? status.models.find((model) => model.id === status.modelId) : void 0 : status?.models.find((model) => model.id === value);
						const languages = nextModel?.acceptsLanguage ? nextModel.languages : [];
						if (next.language !== "auto" && !languages.includes(next.language)) next.language = "auto";
					}
					return next;
				});
			}, [status]);
			const submit = (0, react.useCallback)(async () => {
				if (draft === null || status === null || saving) return;
				const normalized = normalizeSettings(draft);
				setDraft(normalized);
				const patch = {};
				for (const key of SETTINGS_KEYS) if (normalized[key] !== status.settings[key]) patch[key] = normalized[key];
				if (Object.keys(patch).length === 0) return;
				setSaving(true);
				setSaveNotice(null);
				try {
					await saveSettings(patch);
					setSaveNotice({
						tone: "ok",
						key: "settings.saved"
					});
					await refresh(true, false);
				} catch (error) {
					const code = failureCode(error);
					setSaveNotice({
						tone: "error",
						key: code === "download-busy" ? "settings.downloadBusySave" : "settings.saveFailed"
					});
				} finally {
					setSaving(false);
				}
			}, [
				draft,
				refresh,
				saving,
				status
			]);
			const handleSubmit = (0, react.useCallback)((event) => {
				event.preventDefault();
				submit();
			}, [submit]);
			const beginDownload = (0, react.useCallback)(async () => {
				if (downloadId === "" || downloadBusy || status === null) return;
				setDownloadBusy(true);
				setDownloadNotice(null);
				try {
					await startDownload(downloadId);
					await refresh(true, true);
				} catch (error) {
					const code = failureCode(error);
					let key = "settings.downloadFailed";
					if (code === "download-busy") key = "settings.downloadAlreadyRunning";
					else if (code === "download-unavailable" || code === "catalog-missing" || code === "config-unavailable") key = managerUnavailableKey(status.manager.reason);
					setDownloadNotice({
						tone: "error",
						key
					});
				} finally {
					setDownloadBusy(false);
				}
			}, [
				downloadBusy,
				downloadId,
				refresh,
				status
			]);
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
			const lockedForEdit = !canEdit || saving;
			const running = downloadState === "running";
			const managerReady = status.manager.state === "ready";
			const acceptsLanguage = draftModel?.acceptsLanguage === true;
			const languageValue = !acceptsLanguage || draft.language === "auto" || draft.language === "" || availableLanguages.includes(draft.language) ? draft.language || "auto" : "auto";
			const backendValue = draft.backend === "auto" || status.backends.some((backend) => backend.id === draft.backend) ? draft.backend : "auto";
			const modelValue = status.models.some((model) => model.id === draft.model) ? draft.model : "";
			const currentModel = status.modelId === "" ? "" : status.models.find((model) => model.id === status.modelId)?.label ?? status.modelId;
			const explicitModelMissing = status.settings.model !== "" && status.models.length > 0 && status.modelId === "";
			const selectedDownload = status.downloads.find((option) => option.id === downloadId);
			const downloadingLabel = status.download.label ?? selectedDownload?.label ?? "";
			const percent = status.download.percent;
			const progressLabel = percent !== void 0 ? `${percent} %` : void 0;
			const canDownload = canEdit && managerReady && !running && !downloadBusy && downloadId !== "";
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [style, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "vc-settings",
				"aria-label": t("settings.heading"),
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "vc-settingsHead",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", {
								className: "vc-settingsTitle",
								children: t("settings.heading")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "vc-settingsIntro",
								children: t("settings.intro")
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "vc-help",
								children: t("settings.shortcutHint")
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
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "vc-bannerText",
							children: t(status.ready ? "settings.ready" : "settings.notReady")
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("form", {
						className: "vc-form",
						onSubmit: handleSubmit,
						noValidate: true,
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
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											id: `${baseId}-cli`,
											className: "vc-input",
											type: "text",
											value: draft.cliPath,
											placeholder: t("settings.cliPlaceholder"),
											onChange: (event) => updateField("cliPath", event.target.value),
											disabled: lockedForEdit,
											spellCheck: false,
											autoComplete: "off"
										}),
										status.cli.state === "ready" ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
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
										})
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
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
											id: `${baseId}-models-root`,
											className: "vc-input",
											type: "text",
											value: draft.modelsRoot,
											placeholder: t("settings.modelsRootPlaceholder"),
											onChange: (event) => updateField("modelsRoot", event.target.value),
											disabled: lockedForEdit,
											spellCheck: false,
											autoComplete: "off"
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
													children: model.label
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
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
								className: "vc-advanced",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("summary", { children: t("settings.advanced") }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "vc-advancedBody",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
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
												onChange: (event) => updateField("pythonPath", event.target.value),
												disabled: lockedForEdit,
												spellCheck: false,
												autoComplete: "off"
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.pythonHelp")
											})]
										})]
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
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
												onChange: (event) => updateField("modelManagerPath", event.target.value),
												disabled: lockedForEdit,
												spellCheck: false,
												autoComplete: "off"
											}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
												className: "vc-help",
												children: t("settings.managerHelp")
											})]
										})]
									})]
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "vc-settingsFooter",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "submit",
										className: "vc-primary",
										disabled: !canEdit || saving || !dirty || running,
										children: t(saving ? "settings.saving" : "settings.save")
									}),
									saveNotice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
										className: saveNotice.tone === "ok" ? "vc-successText" : "vc-errorText",
										role: saveNotice.tone === "ok" ? "status" : "alert",
										children: t(saveNotice.key)
									}),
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
										children: option.label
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
							!running && !managerReady && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "vc-help",
								children: t(managerUnavailableKey(status.manager.reason))
							}),
							!running && managerReady && status.downloads.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: "vc-help",
								children: t("settings.downloadNone")
							}),
							downloadNotice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
								className: downloadNotice.tone === "error" ? "vc-errorText" : downloadNotice.tone === "ok" ? "vc-successText" : "vc-help",
								role: downloadNotice.tone === "error" ? "alert" : "status",
								children: t(downloadNotice.key, downloadNotice.model === void 0 ? void 0 : { model: downloadNotice.model })
							})
						]
					})
				]
			})] });
		}
		//#endregion
		//#region src/client/controls.ts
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
		/** Build the command definitions; exposed for tests and the client entry. */
		function voiceShortcutCommands(labelFor = defaultLabel) {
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
			const disposers = [];
			try {
				for (const command of voiceShortcutCommands(labelFor)) disposers.push(shortcuts.register(command));
			} catch (error) {
				for (const dispose of disposers.reverse()) try {
					dispose();
				} catch {}
				throw error;
			}
			return () => {
				for (const dispose of disposers) try {
					dispose();
				} catch {}
			};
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
			constructor(onInterrupted) {
				this.onInterrupted = onInterrupted;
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
				} catch (error) {
					await this.release();
					if (error instanceof RecorderError) throw error;
					throw new RecorderError("unavailable");
				}
			}
			/** Stop recording, resample to 16 kHz mono, and encode a WAV Blob. */
			async stop(maxDurationSeconds) {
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
					let decoded;
					try {
						decoded = await context.decodeAudioData(await blob.arrayBuffer());
					} catch {
						throw new RecorderError("decode");
					}
					if (this.aborted) throw new RecorderError("cancelled");
					let samples;
					try {
						const frames = Math.max(1, Math.floor(Math.min(decoded.duration, maxDurationSeconds) * AUDIO_SAMPLE_RATE));
						const OfflineCtor = globalThis.OfflineAudioContext ?? globalThis.webkitOfflineAudioContext;
						if (OfflineCtor === void 0) throw new Error("OfflineAudioContext unavailable");
						const offline = new OfflineCtor(1, frames, AUDIO_SAMPLE_RATE);
						const source = offline.createBufferSource();
						source.buffer = decoded;
						source.connect(offline.destination);
						source.start();
						samples = (await offline.startRendering()).getChannelData(0);
					} catch {
						throw new RecorderError("decode");
					}
					if (this.aborted) throw new RecorderError("cancelled");
					const wav = encodeWav(samples);
					return new Blob([wav], { type: "audio/wav" });
				} finally {
					await this.release();
				}
			}
			/** Stop tracks, close the audio context, and ignore late permission grants. */
			cancel() {
				return this.release();
			}
			release() {
				if (this.releasePromise !== void 0) return this.releasePromise;
				this.aborted = true;
				this.stopping = true;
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
		function transcriptionFeedback(code) {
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
				case "config-unavailable": return {
					key: "setupNeeded",
					tone: "error",
					action: "settings"
				};
				case "empty": return {
					key: "empty",
					tone: "error",
					action: "retry"
				};
				case "audio-too-long":
				case "request-too-large": return {
					key: "tooLong",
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
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(VoiceButtonView, {
				...props,
				liveDraftRevision
			});
		}
		function VoiceButtonView(props) {
			const { sessionId, inputActions, locked = false, onActiveChange, openSettings, liveDraftRevision } = props;
			const t = typeof props.t === "function" ? props.t : fallbackTranslate;
			const [phase, setPhase] = (0, react.useState)("idle");
			const [feedback, setFeedback] = (0, react.useState)(null);
			const [pending, setPending] = (0, react.useState)(void 0);
			const [elapsed, setElapsed] = (0, react.useState)(0);
			const [lastUndo, setLastUndo] = (0, react.useState)(null);
			const [announcement, setAnnouncement] = (0, react.useState)("");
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
			const releaseResources = (0, react.useCallback)(() => {
				clearTimers();
				const recorder = recorderRef.current;
				recorderRef.current = void 0;
				if (recorder !== void 0) recorder.cancel();
				const abort = abortRef.current;
				abortRef.current = void 0;
				abort?.abort();
			}, [clearTimers]);
			const cancelActive = (0, react.useCallback)(() => {
				generation.current += 1;
				releaseResources();
			}, [releaseResources]);
			const resetToIdle = (0, react.useCallback)(() => {
				cancelActive();
				pendingRef.current = void 0;
				spanRef.current = void 0;
				setPending(void 0);
				setFeedback(null);
				setElapsed(0);
				setPhase("idle");
			}, [cancelActive]);
			const showFeedback = (0, react.useCallback)((next) => {
				cancelActive();
				setPending(void 0);
				pendingRef.current = void 0;
				setElapsed(0);
				setFeedback(next);
				setPhase("feedback");
			}, [cancelActive]);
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
					const editor = locateEditor();
					focusDraftEditor(editor);
					if (inputActions.insertText(trimmed, spanRef.current)) {
						const nextRevision = captureRevision();
						focusDraftEditor(editor);
						generation.current += 1;
						spanRef.current = void 0;
						rememberUndo(trimmed, nextRevision);
						setAnnouncement("");
						setFeedback(null);
						setPhase("idle");
					} else {
						generation.current += 1;
						pendingRef.current = trimmed;
						setPending(trimmed);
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
					showFeedback(transcriptionFeedback(code));
				}
			}, [
				captureRevision,
				clearTimers,
				inputActions,
				locateEditor,
				rememberUndo,
				showFeedback
			]);
			const beginDictation = (0, react.useCallback)(async () => {
				if (locked) return;
				cancelActive();
				const run = ++generation.current;
				pendingRef.current = void 0;
				spanRef.current = void 0;
				setPending(void 0);
				setFeedback(null);
				setAnnouncement("");
				setElapsed(0);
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
				maxDurationRef.current = status.maxDurationSeconds > 0 ? status.maxDurationSeconds : 120;
				editorRef.current = findDraftEditor(rootRef.current) ?? (editorRef.current?.isConnected ? editorRef.current : null);
				try {
					spanRef.current = inputActions.captureInsertion();
				} catch {
					spanRef.current = void 0;
				}
				const recorder = new VoiceRecorder(() => {
					if (run !== generation.current) return;
					recorderRef.current = void 0;
					showFeedback({
						key: "interrupted",
						tone: "error",
						action: "retry"
					});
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
					finishDictation(run);
				}, Math.max(1, maxDurationRef.current) * 1e3);
			}, [
				cancelActive,
				finishDictation,
				inputActions,
				locked,
				showFeedback
			]);
			const insertPending = (0, react.useCallback)(() => {
				const text = pendingRef.current;
				if (text === void 0) return;
				try {
					const span = inputActions.captureInsertion();
					const editor = locateEditor();
					focusDraftEditor(editor);
					if (inputActions.insertText(text, span)) {
						const nextRevision = captureRevision();
						focusDraftEditor(editor);
						rememberUndo(text, nextRevision);
						setAnnouncement("");
						resetToIdle();
					}
				} catch {}
			}, [
				captureRevision,
				inputActions,
				locateEditor,
				rememberUndo,
				resetToIdle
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
				undoLastTranscription: () => void 0,
				canUndo: () => false
			});
			commandsRef.current = {
				toggleDictation: () => {
					if (locked) return;
					if (phase === "idle") beginDictation();
					else if (phase === "recording") finishDictation();
					else if (phase === "checking" || phase === "starting") resetToIdle();
				},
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
			const expanded = phase !== "idle";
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
			(0, react.useEffect)(() => {
				if (locked && phase !== "idle") resetToIdle();
			}, [
				locked,
				phase,
				resetToIdle
			]);
			(0, react.useEffect)(() => {
				const controller = new AbortController();
				fetchStatus(false, controller.signal).catch(() => void 0);
				return () => {
					controller.abort();
				};
			}, []);
			(0, react.useEffect)(() => {
				if (phase === "idle") return;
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
			}, [phase, resetToIdle]);
			(0, react.useEffect)(() => {
				if (phase !== "recording") return;
				const onBlur = () => {
					resetToIdle();
				};
				const onVisibility = () => {
					if (document.hidden) resetToIdle();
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
			if (phase === "recording") return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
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
								children: `${t("recording")} ${formatElapsed(elapsed)}`
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "vc-round vc-round--stop",
								"aria-label": t("stop"),
								title: t("stop"),
								onMouseDown: keepComposerFocus,
								onClick: () => {
									finishDictation();
								},
								children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StopIcon, { size: 14 })
							})
						]
					})
				]
			});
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
								children: t(feedback.key)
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
				fr
			}), "voice-cli: locale dictionaries");
			const labelFor = (key) => {
				try {
					const bound = ctx.locale.bind?.(NS);
					if (typeof bound === "function") return bound(key);
				} catch {}
				return en[key] ?? key;
			};
			ctx.effect(() => registerVoiceShortcuts(ctx.shortcuts, labelFor), "voice-cli: keyboard shortcuts");
			const actions = { openSettings: () => {
				const navigation = ctx.get("pluginNavigation");
				if (typeof navigation?.openBundle !== "function") return false;
				navigation.openBundle(PACKAGE_NAME);
				return true;
			} };
			ctx.slots.inject("conversation.input.activity", () => ctx.slots.register({
				name: "conversation.input.activity",
				locale: NS,
				inject: () => actions
			}, VoiceButton));
			ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
				name: "plugins.bundle.config",
				key: PACKAGE_NAME,
				locale: NS,
				inject: () => ({ getLocaleId: () => activeLocale(ctx) })
			}, SettingsPage));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map