/** Scoped styles for the composer activity and the plugin settings page. */
export const CLIENT_CSS = `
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

.vc-historyPanel { position: fixed; z-index: 1000000; display: flex; flex-direction: column; width: min(340px, calc(100vw - 16px)); max-height: min(420px, calc(100vh - 16px)); box-sizing: border-box; padding: 10px 12px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); box-shadow: 0 14px 44px rgba(0, 0, 0, .28); font-size: 12px; line-height: 1.45; }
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
.vc-quickPanel { max-height: min(560px, calc(100vh - 16px)); overflow: hidden; }
.vc-quickSection { display: flex; flex: none; flex-direction: column; gap: 8px; padding-bottom: 10px; margin-bottom: 4px; border-bottom: 0.5px solid var(--dsw-alias-border-l1); }
.vc-quickField { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.vc-quickLabel { font-weight: 500; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-quickLoading { display: flex; align-items: center; gap: 8px; margin: 2px 0; color: var(--dsw-alias-label-secondary); }
.vc-quickRetry { display: flex; }
.vc-quickHistory { display: flex; flex-direction: column; min-height: 0; flex: 1 1 auto; }
.vc-quickHistory .vc-historyList { flex: 1 1 auto; max-height: 180px; }
.vc-quickFoot { display: flex; justify-content: flex-end; padding-top: 10px; margin-top: 2px; border-top: 0.5px solid var(--dsw-alias-border-l1); }
.vc-settings { display: flex; flex-direction: column; gap: 16px; margin: 8px 0 18px; padding: 16px 0 14px; border-top: 0.5px solid var(--dsw-alias-border-l1); border-bottom: 0.5px solid var(--dsw-alias-border-l1); font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); container-type: inline-size; }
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
.vc-field { display: grid; grid-template-columns: minmax(120px, 180px) minmax(0, 1fr); column-gap: 14px; row-gap: 4px; align-items: start; }
.vc-fieldLabel { padding-top: 6px; font-weight: 500; line-height: 1.4; color: var(--dsw-alias-label-primary); }
.vc-fieldControl { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.vc-input, .vc-select { box-sizing: border-box; width: 100%; min-height: 32px; margin: 0; padding: 6px 10px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font: inherit; line-height: 1.4; }
.vc-pathRow { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.vc-pathRow .vc-input { flex: 1 1 200px; width: auto; min-width: 0; }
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
@container (max-width: 760px) {
  .vc-field { grid-template-columns: minmax(0, 1fr); row-gap: 4px; }
  .vc-fieldLabel { padding-top: 0; }
  .vc-installRow { grid-template-columns: minmax(0, 1fr); gap: 1px; }
}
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
`
