/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { oneLine, reasonControl } from './treasury-reason';

describe('reason of a decision', () => {
  it.each([
    '',
    '  \n ',
    '\u0085',
    '\u0007 \t'
  ])('is missing when nothing of %j would be sent', (value) => {
    const required = reasonControl(true);
    required.setValue(value);
    expect(oneLine(value)).toBeNull();
    expect(required.valid).toBe(false);
    const optional = reasonControl(false);
    optional.setValue(value);
    expect(optional.valid).toBe(true);
  });

  it('is sent as one line of at most 1000 characters', () => {
    const reason = reasonControl(true);
    reason.setValue(' Agreed\r\nby the committee\t');
    expect(reason.valid).toBe(true);
    expect(oneLine(reason.value)).toBe('Agreed by the committee');
    reason.setValue('x'.repeat(1001));
    expect(reason.hasError('maxlength')).toBe(true);
  });
});
