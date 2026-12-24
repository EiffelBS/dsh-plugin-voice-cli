/** Plugin configuration schema and in-place readers for volatile fields. */
import z from '@deepseek-ai/schemastery';
import { type ConfigSaveRequest, type VoiceCliSettings } from '../protocol.ts';
/** A volatile schemastery field exposes the latest committed value through get(). */
export interface VolatileField<T> {
    get(): T;
}
export type ConfigValue<T> = T | VolatileField<T>;
/** Raw composition config as delivered to apply(). */
export interface Config {
    cliPath?: ConfigValue<string>;
    modelsRoot?: ConfigValue<string>;
    model?: ConfigValue<string>;
    backend?: ConfigValue<string>;
    language?: ConfigValue<string>;
    pythonPath?: ConfigValue<string>;
    modelManagerPath?: ConfigValue<string>;
    maxDurationSeconds?: ConfigValue<string>;
    persistentServer?: ConfigValue<string>;
    idleUnloadMs?: ConfigValue<string>;
    dictationMode?: ConfigValue<string>;
    silenceStopSeconds?: ConfigValue<string>;
    ttsModel?: ConfigValue<string>;
    ttsVoice?: ConfigValue<string>;
    ttsLanguage?: ConfigValue<string>;
    autoReadAfterInsert?: ConfigValue<string>;
    autoReadAssistantReplies?: ConfigValue<string>;
    readAloudScope?: ConfigValue<string>;
}
export declare const DEFAULT_SETTINGS: VoiceCliSettings;
/** Schema exported to the DSH Loader. Every field is volatile so saving settings needs no restart. */
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    cliPath: z<string, string, "volatile-defined">;
    modelsRoot: z<string, string, "volatile-defined">;
    model: z<string, string, "volatile-defined">;
    backend: z<string, string, "volatile-defined">;
    language: z<string, string, "volatile-defined">;
    pythonPath: z<string, string, "volatile-defined">;
    modelManagerPath: z<string, string, "volatile-defined">;
    maxDurationSeconds: z<string, string, "volatile-defined">;
    persistentServer: z<string, string, "volatile-defined">;
    idleUnloadMs: z<string, string, "volatile-defined">;
    dictationMode: z<string, string, "volatile-defined">;
    silenceStopSeconds: z<string, string, "volatile-defined">;
    ttsModel: z<string, string, "volatile-defined">;
    ttsVoice: z<string, string, "volatile-defined">;
    ttsLanguage: z<string, string, "volatile-defined">;
    autoReadAfterInsert: z<string, string, "volatile-defined">;
    autoReadAssistantReplies: z<string, string, "volatile-defined">;
    readAloudScope: z<string, string, "volatile-defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    cliPath: z<string, string, "volatile-defined">;
    modelsRoot: z<string, string, "volatile-defined">;
    model: z<string, string, "volatile-defined">;
    backend: z<string, string, "volatile-defined">;
    language: z<string, string, "volatile-defined">;
    pythonPath: z<string, string, "volatile-defined">;
    modelManagerPath: z<string, string, "volatile-defined">;
    maxDurationSeconds: z<string, string, "volatile-defined">;
    persistentServer: z<string, string, "volatile-defined">;
    idleUnloadMs: z<string, string, "volatile-defined">;
    dictationMode: z<string, string, "volatile-defined">;
    silenceStopSeconds: z<string, string, "volatile-defined">;
    ttsModel: z<string, string, "volatile-defined">;
    ttsVoice: z<string, string, "volatile-defined">;
    ttsLanguage: z<string, string, "volatile-defined">;
    autoReadAfterInsert: z<string, string, "volatile-defined">;
    autoReadAssistantReplies: z<string, string, "volatile-defined">;
    readAloudScope: z<string, string, "volatile-defined">;
}>>, "plain">;
/** Read every setting fresh from the volatile composition fields. */
export declare function readSettings(config?: Config): VoiceCliSettings;
/** Validate a JSON patch; returns only known fields, already trimmed. */
export declare function parseSettingsPatch(input: unknown): {
    ok: true;
    patch: ConfigSaveRequest;
} | {
    ok: false;
};
