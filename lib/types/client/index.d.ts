import { type ShortcutsServiceLike } from './shortcuts.ts';
export declare const inject: string[];
interface ClientContext {
    effect(work: () => (() => void) | void, label?: string): void;
    get(name: string): unknown;
    locale: {
        register(ns: string, dicts: Record<string, Record<string, string>>): () => void;
        bind?(ns: string): (key: string) => string;
        getLocale?(): {
            active: string;
        };
        getSnapshot?(): {
            active: string;
        };
    };
    shortcuts: ShortcutsServiceLike;
    slots: {
        inject(key: string, callback: () => () => void): () => void;
        register(options: Record<string, unknown>, component: unknown): () => void;
        snapshot?(root?: string): unknown;
    };
}
/** Register locale dictionaries, the composer microphone button, and the settings card. */
export declare function apply(ctx: ClientContext): void;
export {};
