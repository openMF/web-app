/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { dailyLimitForm, policyForm, readPolicy } from './policy-form';
import { treasuryConfiguration } from './treasury-configuration.fixtures';
import { isSameConfiguration, withPolicy } from './treasury-policy';

describe('policy form', () => {
  it('returns the configuration unchanged when nothing was typed', () => {
    const configuration = treasuryConfiguration();
    configuration.services[0].limits.ceilingBatchAmount = null;
    configuration.dailyLimits[0].maximumAmount = '9999999999999.999999';
    const proposed = withPolicy(configuration, readPolicy(policyForm(configuration)));
    expect(proposed).toEqual(configuration);
    expect(isSameConfiguration(configuration, proposed)).toBe(true);
  });

  it('keeps every digit that was typed', () => {
    const form = policyForm(treasuryConfiguration());
    form.controls.limits.at(0).controls.maximumBatchAmount.setValue(' 1234567890123.45 ');
    form.controls.limits.at(0).controls.maximumBatchItems.setValue('80');
    const { maximumBatchAmount, maximumBatchItems } = readPolicy(form).limits[0];
    expect(maximumBatchAmount).toBe('1234567890123.45');
    expect(maximumBatchItems).toBe(80);
  });

  it('reads an empty value as not stated, never as zero', () => {
    const form = policyForm(treasuryConfiguration());
    form.controls.limits.at(0).controls.ceilingBatchAmount.setValue('');
    form.controls.limits.at(0).controls.ceilingBatchItems.setValue('');
    expect(readPolicy(form).limits[0]).toMatchObject({ ceilingBatchAmount: null, ceilingBatchItems: null });
  });

  it.each([
    '1.5',
    '-1',
    '1e2',
    'ten'
  ])('does not read %s as a number of items', (typed) => {
    const form = policyForm(treasuryConfiguration());
    form.controls.limits.at(0).controls.maximumBatchItems.setValue(typed);
    expect(readPolicy(form).limits[0].maximumBatchItems).toBeNaN();
  });

  it('fixes what an existing daily limit applies to, and still sends it', () => {
    const form = policyForm(treasuryConfiguration());
    expect(form.controls.dailyLimits.at(1).controls.currencyCode.disabled).toBe(true);
    expect(readPolicy(form).dailyLimits[1]).toMatchObject({ currencyCode: 'MXN', classification: 'ENTITY' });
    expect(dailyLimitForm().controls.currencyCode.enabled).toBe(true);
  });
});
