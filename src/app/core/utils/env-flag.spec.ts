/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readEnvFlag, readEnvPositiveInteger } from './env-flag';

describe('readEnvFlag', () => {
  it('reads the string values that env.js gives', () => {
    expect(readEnvFlag('false', true)).toBe(false);
    expect(readEnvFlag('true', false)).toBe(true);
    expect(readEnvFlag(' FALSE ', true)).toBe(false);
  });

  it('reads boolean values', () => {
    expect(readEnvFlag(false, true)).toBe(false);
    expect(readEnvFlag(true, false)).toBe(true);
  });

  it('gives the default value when the setting is empty, missing or unknown', () => {
    expect(readEnvFlag('', true)).toBe(true);
    expect(readEnvFlag(undefined, true)).toBe(true);
    expect(readEnvFlag(null, false)).toBe(false);
    expect(readEnvFlag('$MIFOS_PRELOAD_LOANS', true)).toBe(true);
    expect(readEnvFlag('no', true)).toBe(true);
  });
});

describe('readEnvPositiveInteger', () => {
  it('reads whole numbers given as strings or numbers', () => {
    expect(readEnvPositiveInteger('600', 300)).toBe(600);
    expect(readEnvPositiveInteger(' 45 ', 300)).toBe(45);
    expect(readEnvPositiveInteger(120, 300)).toBe(120);
  });

  it('gives the default value when the setting is empty, missing, zero, negative or not a whole number', () => {
    expect(readEnvPositiveInteger('', 300)).toBe(300);
    expect(readEnvPositiveInteger(undefined, 300)).toBe(300);
    expect(readEnvPositiveInteger('$MIFOS_HTTP_CACHE_TTL_SECONDS', 300)).toBe(300);
    expect(readEnvPositiveInteger('0', 300)).toBe(300);
    expect(readEnvPositiveInteger('-5', 300)).toBe(300);
    expect(readEnvPositiveInteger('1.5', 300)).toBe(300);
    expect(readEnvPositiveInteger('1e3', 300)).toBe(300);
  });
});
