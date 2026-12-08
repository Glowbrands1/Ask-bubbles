import { withoutAppLines } from "@/lib/ai/app-sentences";
import { placeFromCueEnabled, roleSlashStoreEnabled } from "@/lib/config/chat-quality-flags";
import type { StoreIndex } from "@/lib/stores/resolver";

import { readLocation } from "./location-mention";

/*
 * PLACE_FROM_CUE_ENABLED (port of the sibling app's gate finding, 6 Nov 2026, sf-s28): "create a
 * corrective action for <name> from bellevue" says which store the employee is from, but "from" is
 * no place cue for the store reader, so the store was never read and the card silently took the
 * employee's own store. With the flag on, "for <one to three name words> from <word>" is read as
 * "at <word>" — for the store readers only (`location-scope.ts`, `ai/intake-augment.ts`); nothing
 * else sees the change. Only that shape: "she transferred from …", "a call from the store", "a
 * complaint from a guest" and "from 10/5" are left as they are. The store still has to be one the
 * roster names.
 */
const FOR_NAME_FROM = /(\bfor\s+(?:[\p{L}'’-]+\s+){1,3}?)from\s+(?=\p{L})/giu;

/*
 * ROLE_SLASH_STORE_ENABLED (port from the sibling app, its 6efcb4c; HR's own chat there, 7 Dec 2026, audited 8 Dec 2026):
 * "create offer letter for <P> for asd / kearney at 16/hr" made the offer letter with no location and asked "Location".
 * The same here: "for gm / dodge" named no store, though "for gm at dodge" does. "<title> / <place>" is the paperwork's
 * own shape. With the flag on, a store title's short form (the same short forms `title-not-part-of-name.ts` reads, and
 * "am") followed by "/" reads as "<title> at", so the place after it is the store. "8/12", "16/hr" and "and/or" are left
 * alone. The store still has to be one the roster names.
 */
const ROLE_SLASH = /\b(tm|tmpt|tmft|tl|sl|sm|asm|agm|gm|am)\s*\/\s*(?=\p{L})/giu;

/** "gm / dodge" as "gm at dodge", with ROLE_SLASH_STORE_ENABLED on. */
function roleSlashText(text: string): string {
  return roleSlashStoreEnabled() ? text.replace(ROLE_SLASH, "$1 at ") : text;
}

/** The text the store reader reads: "for <name> from <store>" as "for <name> at <store>" with the flag on. */
export function placeText(text: string): string {
  const slashed = roleSlashText(text);
  return placeFromCueEnabled() ? slashed.replace(FOR_NAME_FROM, "$1at ") : slashed;
}

/**
 * The stores the text names. With the flag on, the manager's own words come first: the lines the app
 * writes back onto a turn ("It happened at …", `ai/app-sentences.ts`) are the app's earlier reading,
 * so they count only when the manager's words name no store. Off, as before.
 */
export function placeReading(text: string, index: StoreIndex): ReturnType<typeof readLocation> {
  if (!placeFromCueEnabled()) return readLocation(roleSlashText(text), index);
  const own = readLocation(placeText(withoutAppLines(text)), index);
  return own.mentions.length > 0 ? own : readLocation(placeText(text), index);
}
