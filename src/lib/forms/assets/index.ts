
/**
 * ============================================================================
 * THE APPROVED IMAGE ASSETS, AND THE ONLY WAY A DOCUMENT REACHES ONE
 * ============================================================================
 *
 * A template version names a logo by KEY. This registry is what a key resolves
 * to, and it is a closed list: the only images a printed form can ever carry
 * are the ones committed here, having come from an authoritative source
 * document. There is no path from stored template JSON — which an administrator
 * can edit — to arbitrary bytes on a signed HR record, and no path to the
 * network at render time either.
 *
 * BUNDLED RATHER THAN FETCHED, DELIBERATELY. The alternative was a row in
 * `form_template_assets` plus a Storage read on every download. That buys
 * nothing here and costs a network round trip inside PDF generation, plus a new
 * failure mode whose symptom is a corporate document printing without its logo.
 * These bytes ship with the deployment, so Preview and Production render the
 * same mark with no fetch and nothing to go wrong. `form_template_assets`
 * continues to do its own job — holding the official REFERENCE COPY of each
 * form — and is not repurposed.
 *
 * ADDING AN ASSET IS ADDING A ROW HERE. Nothing about this file is specific to
 * one brand or one template: the renderer asks for a key, and a version decides
 * which key. No code in the render path names a template.
 */

import { BCS_LOGO_WHITE } from "./bcs-logo-white";
import { JBA_OFFER_FOOTER } from "./jba-offer-footer";
import { JBA_OFFER_HEADER } from "./jba-offer-header";

export interface ImageAsset {
  key: string;
  label: string;
  sha256: string;
  width: number;
  height: number;
  source: string;
  base64: string;
}

/**
 * The offer-letter wordmark. Other forms still print no logo: a version has
 * to name this key, and only the offer letters do.
 */
export const BCS_LOGO_ASSET_KEY = "buff-city-soap";
/** The JB & Associates letterhead on every page of an offer letter. */
export const JBA_OFFER_HEADER_KEY = "jba-offer-header";
export const JBA_OFFER_FOOTER_KEY = "jba-offer-footer";

/**
 * Registered image assets, by key. The offer letters name
 * {@link BCS_LOGO_ASSET_KEY}. Nothing else in the library does.
 */
const REGISTRY: Record<string, ImageAsset> = {
  [BCS_LOGO_ASSET_KEY]: {
    key: BCS_LOGO_ASSET_KEY,
    label: "Buff City Soap",
    sha256: BCS_LOGO_WHITE.sha256,
    width: BCS_LOGO_WHITE.width,
    height: BCS_LOGO_WHITE.height,
    source: "White wordmark from Buff City Soap's offer letter.",
    base64: BCS_LOGO_WHITE.base64,
  },
  [JBA_OFFER_HEADER_KEY]: {
    key: JBA_OFFER_HEADER_KEY,
    label: "JB & Associates letterhead",
    sha256: JBA_OFFER_HEADER.sha256,
    width: JBA_OFFER_HEADER.width,
    height: JBA_OFFER_HEADER.height,
    source: "Header from the JB & Associates offer-letter letterhead.",
    base64: JBA_OFFER_HEADER.base64,
  },
  [JBA_OFFER_FOOTER_KEY]: {
    key: JBA_OFFER_FOOTER_KEY,
    label: "JB & Associates letterhead footer",
    sha256: JBA_OFFER_FOOTER.sha256,
    width: JBA_OFFER_FOOTER.width,
    height: JBA_OFFER_FOOTER.height,
    source: "Footer from the JB & Associates offer-letter letterhead.",
    base64: JBA_OFFER_FOOTER.base64,
  },
};

/** Every approved asset, for tests and for an administrator's picker. */
export function imageAssets(): ImageAsset[] {
  return Object.values(REGISTRY);
}

/**
 * Resolves a key to an approved asset, or `null`.
 *
 * NULL RATHER THAN THROWING. A logo that cannot be resolved must not stop a
 * manager downloading a disciplinary record; the form prints without the mark
 * and the rest of the page is unchanged. A missing asset is a deployment
 * mistake to fix, not a reason to withhold the document.
 */
export function resolveImageAsset(key: string): ImageAsset | null {
  return REGISTRY[key] ?? null;
}

/** The decoded PNG bytes. Cached, because a PDF download should not re-decode. */
const decoded = new Map<string, Uint8Array>();

export function imageAssetBytes(asset: ImageAsset): Uint8Array {
  const cached = decoded.get(asset.key);
  if (cached) return cached;
  const binary = Buffer.from(asset.base64, "base64");
  const bytes = Uint8Array.from(binary);
  decoded.set(asset.key, bytes);
  return bytes;
}
