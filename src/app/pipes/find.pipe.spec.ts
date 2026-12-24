/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FindPipe } from './find.pipe';

describe('FindPipe', () => {
  let pipe: FindPipe;

  const sampleOptions: Array<{ id: number; name: string; count: number | null; isDefault?: boolean }> = [
    { id: 1, name: 'Active', count: 0, isDefault: false },
    { id: 2, name: 'Pending', count: 5, isDefault: true },
    { id: 3, name: '<script>alert("xss")</script>Safe', count: null }
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [FindPipe]
    });
    pipe = TestBed.inject(FindPipe);
  });

  it('finds and returns the matching string property', () => {
    expect(pipe.transform(1, sampleOptions, 'id', 'name')).toBe('Active');
    expect(pipe.transform(2, sampleOptions, 'id', 'name')).toBe('Pending');
  });

  it('preserves falsy numeric 0 and boolean false property values', () => {
    expect(pipe.transform(1, sampleOptions, 'id', 'count')).toBe('0');
    expect(pipe.transform(1, sampleOptions, 'id', 'isDefault')).toBe('false');
  });

  it('returns empty string when value, options, key, or property is missing or invalid', () => {
    expect(pipe.transform(null, sampleOptions, 'id', 'name')).toBe('');
    expect(pipe.transform(undefined, sampleOptions, 'id', 'name')).toBe('');
    expect(pipe.transform(1, null, 'id', 'name')).toBe('');
    expect(pipe.transform(1, 'not-an-array', 'id', 'name')).toBe('');
    expect(pipe.transform(1, sampleOptions, '', 'name')).toBe('');
    expect(pipe.transform(1, sampleOptions, 'id', '')).toBe('');
  });

  it('returns empty string when no matching option or property is found', () => {
    expect(pipe.transform(999, sampleOptions, 'id', 'name')).toBe('');
    expect(pipe.transform(3, sampleOptions, 'id', 'count')).toBe('');
    expect(pipe.transform(1, sampleOptions, 'id', 'nonExistent')).toBe('');
  });

  it('sanitizes HTML in string results', () => {
    const result = pipe.transform(3, sampleOptions, 'id', 'name');
    expect(result).not.toContain('<script>');
    expect(result).toContain('Safe');
  });

  describe('cache invalidation on in-place array mutation', () => {
    it('reflects newly pushed options', () => {
      const options = [{ id: 1, name: 'Active' }];
      expect(pipe.transform(1, options, 'id', 'name')).toBe('Active');
      expect(pipe.transform(2, options, 'id', 'name')).toBe('');

      options.push({ id: 2, name: 'Pending' });
      expect(pipe.transform(2, options, 'id', 'name')).toBe('Pending');
    });

    it('reflects removed options', () => {
      const options = [
        { id: 1, name: 'Active' },
        { id: 2, name: 'Pending' }
      ];
      expect(pipe.transform(2, options, 'id', 'name')).toBe('Pending');

      options.pop();
      expect(pipe.transform(2, options, 'id', 'name')).toBe('');
    });

    it('reflects replaced option objects at the same index', () => {
      const options = [
        { id: 1, name: 'Active' },
        { id: 2, name: 'Pending' }
      ];
      expect(pipe.transform(2, options, 'id', 'name')).toBe('Pending');

      options[1] = { id: 2, name: 'Approved' };
      expect(pipe.transform(2, options, 'id', 'name')).toBe('Approved');
    });

    it('reflects mutated lookup key values', () => {
      const options = [{ id: 1, name: 'Active' }];
      expect(pipe.transform(1, options, 'id', 'name')).toBe('Active');

      options[0].id = 99;
      expect(pipe.transform(1, options, 'id', 'name')).toBe('');
      expect(pipe.transform(99, options, 'id', 'name')).toBe('Active');
    });

    it('reflects mutated property values', () => {
      const options = [{ id: 1, name: 'Active' }];
      expect(pipe.transform(1, options, 'id', 'name')).toBe('Active');

      options[0].name = 'Closed';
      expect(pipe.transform(1, options, 'id', 'name')).toBe('Closed');
    });
  });
});
