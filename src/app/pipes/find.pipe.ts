/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform, SecurityContext, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';

interface LookupCacheEntry {
  length: number;
  entries: Array<{ option: any; keyValue: any }>;
  valueMap: Map<any, any>;
}

/**
 * Cache for storing lookup maps per options array reference.
 * Uses WeakMap to allow garbage collection when options arrays are no longer referenced.
 * Tracks array length, option references, and lookup key values to invalidate on in-place mutations.
 * Structure: WeakMap<optionsArray, Map<lookupKey, LookupCacheEntry>>
 */
const lookupCache = new WeakMap<any[], Map<string, LookupCacheEntry>>();

@Pipe({ name: 'find' })
export class FindPipe implements PipeTransform {
  private sanitizer = inject(DomSanitizer);

  transform(value: any, options: any, key: string, property: string): string {
    if (!Array.isArray(options) || !key || !property || value === null || value === undefined) {
      return '';
    }

    // Get or create the cache for this options array
    let keyMap = lookupCache.get(options);
    if (!keyMap) {
      keyMap = new Map<string, LookupCacheEntry>();
      lookupCache.set(options, keyMap);
    }

    // Get or rebuild the lookup map for this specific key if the array mutated in place
    let cacheEntry = keyMap.get(key);
    if (!cacheEntry || !this.isCacheValid(cacheEntry, options, key)) {
      cacheEntry = this.buildCacheEntry(options, key);
      keyMap.set(key, cacheEntry);
    }

    // O(1) lookup
    const optionFound = cacheEntry.valueMap.get(value);
    const result = optionFound ? optionFound[property] : undefined;

    if (result === null || result === undefined) {
      return '';
    }

    // Sanitize string results to prevent XSS
    if (typeof result === 'string') {
      return this.sanitizer.sanitize(SecurityContext.HTML, result) || '';
    }

    return String(result);
  }

  private isCacheValid(cacheEntry: LookupCacheEntry, options: any[], key: string): boolean {
    if (cacheEntry.length !== options.length) {
      return false;
    }
    for (let i = 0; i < options.length; i++) {
      const option = options[i];
      const snapshot = cacheEntry.entries[i];
      const keyValue = option ? option[key] : undefined;
      if (option !== snapshot.option || !Object.is(keyValue, snapshot.keyValue)) {
        return false;
      }
    }
    return true;
  }

  private buildCacheEntry(options: any[], key: string): LookupCacheEntry {
    const valueMap = new Map<any, any>();
    const entries: Array<{ option: any; keyValue: any }> = [];
    for (const option of options) {
      const keyValue = option ? option[key] : undefined;
      entries.push({ option, keyValue });
      if (option && keyValue !== undefined && keyValue !== null) {
        valueMap.set(keyValue, option);
      }
    }
    return { length: options.length, entries, valueMap };
  }
}
