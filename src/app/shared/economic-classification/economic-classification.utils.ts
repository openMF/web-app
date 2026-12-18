/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import {
  CatalogFailure,
  CatalogMetadata,
  CatalogRef,
  EconomicGroup,
  IndustryClass,
  IndustryPathNode,
  IndustrySector
} from './economic-classification.models';

/** Backend search limits (`ClassificationSearch` and `ClassificationText`). */
export const SEARCH_MAX_LIMIT = 50;
export const SEARCH_QUERY_LENGTH = 100;
export const SEARCH_QUERY_WORDS = 6;
export const SCIAN_CLASS_DIGITS = 6;
export const SINCO_CODE_DIGITS = 4;

/** Display order of the economic groups; the group of each sector comes from the catalog. */
export const ECONOMIC_GROUPS: readonly EconomicGroup[] = [
  'PRIMARIA',
  'SECUNDARIA',
  'TERCIARIA'
];

/** Ordinal shown with a group label, e.g. "2 · Secondary". */
export function economicGroupNumber(group: EconomicGroup | null | undefined): string {
  const index = group ? ECONOMIC_GROUPS.indexOf(group) : -1;
  return index < 0 ? '' : String(index + 1);
}

export interface SectorGroup {
  group: EconomicGroup;
  sectors: IndustrySector[];
}

/** Groups sectors by their catalog `economicGroup`, keeping the server order inside each group. */
export function groupSectors(sectors: readonly IndustrySector[]): SectorGroup[] {
  return ECONOMIC_GROUPS.map((group) => ({
    group,
    sectors: sectors.filter((sector) => sector.economicGroup === group)
  })).filter((entry) => entry.sectors.length > 0);
}

/** Lower-cases and strips accents the way the backend `name_search` column does. */
export function normalizeCatalogText(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Splits `text` into segments marking every accent- and case-insensitive occurrence of each word
 * of `query`. An all-digit query only marks a code prefix, matching the backend code search.
 */
export function highlightSegments(
  text: string,
  query: string | null | undefined,
  codePrefix = false
): HighlightSegment[] {
  const source = Array.from((text ?? '').normalize('NFC'));
  const trimmed = (query ?? '').trim();
  if (!source.length || !trimmed) {
    return source.length ? [{ text: source.join(''), match: false }] : [];
  }
  const marks = new Array<boolean>(source.length).fill(false);
  if (codePrefix) {
    if (/^[0-9]+$/.test(trimmed) && source.join('').startsWith(trimmed)) {
      marks.fill(true, 0, trimmed.length);
    }
  } else {
    // Normalise character by character so each normalised position maps back to its original character.
    const owners: number[] = [];
    let normalized = '';
    source.forEach((character, index) => {
      const folded = normalizeCatalogText(character);
      normalized += folded;
      for (let i = 0; i < folded.length; i++) owners.push(index);
    });
    for (const word of normalizeCatalogText(trimmed).split(/\s+/).filter(Boolean)) {
      for (let at = normalized.indexOf(word); at >= 0; at = normalized.indexOf(word, at + 1)) {
        for (let i = at; i < at + word.length; i++) marks[owners[i]] = true;
      }
    }
  }
  const segments: HighlightSegment[] = [];
  source.forEach((character, index) => {
    const last = segments[segments.length - 1];
    if (last && last.match === marks[index]) {
      last.text += character;
    } else {
      segments.push({ text: character, match: marks[index] });
    }
  });
  return segments;
}

export type SearchQueryProblem = 'tooLong' | 'codeTooLong' | 'tooManyWords';

/** Reports a query the backend would reject with 400, so the picker can explain it instead. */
export function searchQueryProblem(query: string, codeDigits: number): SearchQueryProblem | null {
  const trimmed = query.trim();
  if (trimmed.length > SEARCH_QUERY_LENGTH) return 'tooLong';
  if (/^[0-9]+$/.test(trimmed)) return trimmed.length > codeDigits ? 'codeTooLong' : null;
  return normalizeCatalogText(trimmed).split(/\s+/).filter(Boolean).length > SEARCH_QUERY_WORDS ? 'tooManyWords' : null;
}

/** The active version of a catalog, or null before one is activated. */
export function activeCatalogVersion(metadata: CatalogMetadata | null | undefined) {
  if (!metadata?.activeVersion) return null;
  return metadata.versions?.find((version) => version.active && version.version === metadata.activeVersion) ?? null;
}

/** True when an entry belongs to the catalog's active version. */
export function isCurrentCatalog(catalog: CatalogRef | null | undefined, metadata: CatalogMetadata | null | undefined) {
  return (
    !!catalog &&
    !!metadata?.activeVersion &&
    catalog.code === metadata.code &&
    catalog.version === metadata.activeVersion
  );
}

/**
 * A class or occupation can be chosen for a new write only while it is active in the active
 * version. A stored id of an older version stays as it is; it is never swapped for a newer entry
 * that happens to share the code.
 */
export function isSelectable(
  entry: { active: boolean; catalog: CatalogRef } | null | undefined,
  metadata: CatalogMetadata | null | undefined
): boolean {
  return !!entry?.active && isCurrentCatalog(entry.catalog, metadata);
}

/** The path node of one level of a class, e.g. its sector. */
export function pathNode(industryClass: IndustryClass | null | undefined, level: IndustryPathNode['level']) {
  return industryClass?.path?.find((node) => node.level === level) ?? null;
}

/** Display code of a path node: the range of a grouped sector, otherwise the code. */
export function nodeCode(node: Pick<IndustryPathNode, 'code' | 'displayCode'> | null | undefined): string {
  return node?.displayCode || node?.code || '';
}

/** Maps a failed catalog read to the inline state the picker shows. */
export function catalogFailure(error: unknown): CatalogFailure {
  const status = error instanceof HttpErrorResponse ? error.status : (error as { status?: number })?.status;
  // Fineract wraps the specific code in errors[]; the top-level code is the generic resource.not.found.
  const body = (error as HttpErrorResponse)?.error;
  const codes: unknown[] = [
    body?.userMessageGlobalisationCode,
    ...(Array.isArray(body?.errors)
      ? body.errors.map((entry: { userMessageGlobalisationCode?: unknown }) => entry?.userMessageGlobalisationCode)
      : [])
  ];
  const unavailable = codes.some((code) => typeof code === 'string' && code.endsWith('catalog.unavailable'));
  if (status === 403) return 'forbidden';
  if (status === 404 && unavailable) return 'unavailable';
  if (status === 404) return 'notFound';
  if (status === 400) return 'invalid';
  return 'error';
}
