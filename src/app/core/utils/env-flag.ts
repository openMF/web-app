/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Reads a true/false setting from `window.env`.
 * The Docker image writes each setting into env.js as a string, thus 'false' must give false.
 * An empty, missing or unknown value gives the default value.
 */
export function readEnvFlag(value: unknown, defaultValue: boolean): boolean {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  if (text === 'true') return true;
  if (text === 'false') return false;
  return defaultValue;
}
