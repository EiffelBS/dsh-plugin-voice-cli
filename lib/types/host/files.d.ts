import type { PickerListing } from '../protocol.ts';
/** Upper bound on entries returned per folder. */
export declare const MAX_PICKER_ENTRIES = 500;
/**
 * List one folder for the program chooser. Missing requested paths fall back
 * to the host account's home so opening with an old configured path still
 * shows a usable starting point. Only folders and program candidates are
 * returned; hidden names are omitted.
 * @param requested - absolute folder (or program path, whose folder is listed).
 * @returns one listing level with roots and navigation target.
 */
export declare function listPickerDirectory(requested: string): PickerListing;
