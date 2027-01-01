/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';
import { startsWithLetterValidator } from './starts-with-letter.validator';

describe('startsWithLetterValidator', () => {
  it.each([
    'Angel',
    'Ángel',
    'A\u0301ngel',
    'Şahin',
    'Ñato',
    'Østby',
    'Иван',
    'कुमारी',
    'محمد',
    '王伟',
    'เอก'
  ])('accepts %s', (name) => {
    expect(startsWithLetterValidator(new FormControl(name))).toBeNull();
  });

  it.each([
    '1Angel',
    '_Angel',
    '[Angel',
    '-Angel',
    ' Angel',
    '१कुमारी',
    '😀Angel'
  ])('refuses "%s"', (name) => {
    expect(startsWithLetterValidator(new FormControl(name))).toHaveProperty('pattern');
  });

  it('leaves an empty value to the required validator', () => {
    expect(startsWithLetterValidator(new FormControl(''))).toBeNull();
  });
});
