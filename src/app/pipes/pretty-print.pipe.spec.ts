/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import * as vkbeautify from 'vkbeautify';
import { PrettyPrintPipe } from './pretty-print.pipe';

jest.mock('vkbeautify', () => {
  const actual = jest.requireActual('vkbeautify');
  return {
    __esModule: true,
    json: jest.fn(actual.json.bind(actual))
  };
});

describe('PrettyPrintPipe', () => {
  let pipe: PrettyPrintPipe;

  beforeEach(() => {
    pipe = new PrettyPrintPipe();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should create an instance', () => {
    expect(pipe).toBeTruthy();
  });

  it('should return an empty string for null, undefined, or non-string values', () => {
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform(undefined)).toBe('');
    expect(pipe.transform(123)).toBe('');
    expect(pipe.transform({ a: 1 })).toBe('');
    expect(pipe.transform(true)).toBe('');
  });

  it('should pretty-print a valid JSON object string', () => {
    const input = '{"name":"Mifos","active":true}';
    const result = pipe.transform(input);

    expect(vkbeautify.json).toHaveBeenCalledWith(input);
    expect(result).toBe('{\n    "name": "Mifos",\n    "active": true\n}');
  });

  it('should return the original string if vkbeautify throws an error', () => {
    const invalidJson = '{invalid: json}';
    (vkbeautify.json as jest.Mock).mockImplementationOnce(() => {
      throw new Error('Parse error');
    });

    expect(pipe.transform(invalidJson)).toBe(invalidJson);
  });

  it('should return non-object strings unchanged', () => {
    expect(pipe.transform('')).toBe('');
    expect(pipe.transform('plain text')).toBe('plain text');
    expect(pipe.transform('[1, 2, 3]')).toBe('[1, 2, 3]');
    expect(pipe.transform('{unclosed')).toBe('{unclosed');
    expect(pipe.transform('unopened}')).toBe('unopened}');
  });
});
