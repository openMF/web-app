/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { configurationVersion, pendingProposal, treasuryConfiguration } from './treasury-configuration.fixtures';
import {
  activeVersion,
  currenciesWithoutDailyLimit,
  dailyLimitErrors,
  hasDuplicateDailyLimit,
  isComplete,
  isSameConfiguration,
  pendingVersion,
  policyDifferences,
  previousVersion,
  serviceLimitErrors,
  withPolicy
} from './treasury-policy';
import { DailyLimit, PolicyEdit, ServiceLimits, TreasuryConfiguration } from './treasury-policy.models';

const limits = (changes: Partial<ServiceLimits> = {}): ServiceLimits => ({
  ...treasuryConfiguration().services[0].limits,
  ...changes
});
const daily = (changes: Partial<DailyLimit> = {}): DailyLimit => ({
  ...treasuryConfiguration().dailyLimits[0],
  ...changes
});
const unchanged = ({ services, dailyLimits, authorization }: TreasuryConfiguration): PolicyEdit => ({
  limits: services.map((service) => ({ ...service.limits })),
  dailyLimits: dailyLimits.map((limit) => ({ ...limit })),
  authorization: { ...authorization! }
});

describe('treasury policy versions', () => {
  it('never takes a proposal or a rejected version for the policy in force', () => {
    const versions = [
      pendingProposal(4),
      configurationVersion(3, { status: 'REJECTED' }),
      configurationVersion(2),
      configurationVersion(1)
    ];
    expect(activeVersion(versions)?.version).toBe(2);
    expect(pendingVersion(versions)?.version).toBe(4);
  });

  it('has nothing in force before the first approval', () => {
    expect(activeVersion([pendingProposal(1)])).toBeNull();
    expect(pendingVersion([])).toBeNull();
  });

  it('compares a version with what was in force when it was proposed', () => {
    const versions = [
      configurationVersion(4),
      configurationVersion(3, { status: 'REJECTED' }),
      configurationVersion(2),
      configurationVersion(1)
    ];
    expect(previousVersion(versions, versions[0])?.version).toBe(2);
    expect(previousVersion(versions, versions[1])?.version).toBe(2);
    expect(previousVersion(versions, versions[3])).toBeNull();
  });
});

describe('complete replacement of the configuration', () => {
  it.each([
    'transportProfileReference',
    'encryptionKeyReference',
    'signingKeyReference',
    'certificateReference'
  ])('is not possible while %s is withheld', (reference) => {
    const configuration = treasuryConfiguration();
    configuration.hostToHost[reference] = null;
    expect(isComplete(configuration)).toBe(false);
  });

  it('is not possible while the STP profile is withheld or a section is missing', () => {
    const { stp } = treasuryConfiguration();
    expect(isComplete(treasuryConfiguration())).toBe(true);
    expect(isComplete(treasuryConfiguration({ stp: { ...stp, profileReference: null } }))).toBe(false);
    expect(isComplete(treasuryConfiguration({ stp: { enabled: false, profileReference: null } }))).toBe(true);
    expect(isComplete(treasuryConfiguration({ authorization: null }))).toBe(false);
  });

  it('changes only the edited policy and keeps every other field, known or not', () => {
    const base = treasuryConfiguration({ laterSection: { kept: ['as it is'] } });
    base.services[0] = { ...base.services[0], bankService: 'PROVEEDORES' } as (typeof base.services)[0];
    Object.assign(base.services[0].limits, { laterLimit: 7 });
    Object.assign(base.dailyLimits[1], { laterField: 'kept' });
    const before = JSON.parse(JSON.stringify(base));

    const edit = unchanged(treasuryConfiguration());
    edit.limits[0].maximumBatchAmount = '2500.25';
    const proposed = withPolicy(base, edit);

    const expected = JSON.parse(JSON.stringify(before));
    expected.services[0].limits.maximumBatchAmount = '2500.25';
    expect(proposed).toEqual(expected);
    expect(base).toEqual(before);
  });

  it('drops a removed daily limit and does not give its fields to another one', () => {
    const base = treasuryConfiguration();
    Object.assign(base.dailyLimits[1], { laterField: 'of the entity limit' });
    const edit = unchanged(treasuryConfiguration());
    edit.dailyLimits = [
      edit.dailyLimits[0],
      edit.dailyLimits[2],
      daily({ currencyCode: 'USD', classification: 'CUSTOMER' })
    ];
    const proposed = withPolicy(base, edit).dailyLimits;
    expect(proposed).toHaveLength(3);
    expect(proposed.some((limit) => 'laterField' in limit)).toBe(false);
  });
});

describe('differences between two versions', () => {
  it('lists each changed value with the value approved before', () => {
    const { groups, otherSections } = policyDifferences(treasuryConfiguration(), pendingProposal(2).configuration);
    expect(otherSections).toEqual([]);
    expect(groups).toEqual([
      {
        scope: 'service',
        serviceCode: 'CUSTOMER_PAYMENTS',
        currencyCode: 'MXN',
        classification: 'CUSTOMER',
        presence: 'changed',
        changes: [{ field: 'maximumBatchAmount', kind: 'amount', previous: '2000', proposed: '3000' }]
      }
    ]);
  });

  it('does not take another spelling of the same amount for a change', () => {
    const proposed = treasuryConfiguration();
    proposed.services[0].limits.warningBatchAmount = '1500.500000';
    expect(isSameConfiguration(treasuryConfiguration(), proposed)).toBe(true);
  });

  it('tells amounts apart that a JavaScript number cannot', () => {
    const previous = treasuryConfiguration();
    const proposed = treasuryConfiguration();
    previous.dailyLimits[0].maximumAmount = '9999999999999.000001';
    proposed.dailyLimits[0].maximumAmount = '9999999999999.000002';
    expect(Number('9999999999999.000001')).toBe(Number('9999999999999.000002'));
    expect(policyDifferences(previous, proposed).groups[0].changes).toHaveLength(1);
  });

  it('reports added and removed daily limits per currency and group', () => {
    const proposed = treasuryConfiguration();
    proposed.dailyLimits.splice(1, 1);
    proposed.dailyLimits.push(daily({ currencyCode: 'USD', classification: 'CUSTOMER' }));
    const groups = policyDifferences(treasuryConfiguration(), proposed).groups;
    expect(
      groups.map(({ currencyCode, classification, presence }) => [
        currencyCode,
        classification,
        presence
      ])
    ).toEqual([
      [
        'USD',
        'CUSTOMER',
        'added'
      ],
      [
        'MXN',
        'ENTITY',
        'removed'
      ]
    ]);
  });

  it('reports a changed rule for exceeded limits', () => {
    const proposed = treasuryConfiguration({
      authorization: { policyReference: 'TEST-POLICY-2', limitExceeded: 'PROHIBITED' }
    });
    expect(policyDifferences(treasuryConfiguration(), proposed).groups[0].changes).toEqual([
      { field: 'policyReference', kind: 'text', previous: 'TEST-POLICY-1', proposed: 'TEST-POLICY-2' },
      { field: 'limitExceeded', kind: 'rule', previous: 'EXCEPTION_APPROVAL', proposed: 'PROHIBITED' }
    ]);
  });

  it('names the sections that change outside this screen, without their values', () => {
    const proposed = treasuryConfiguration();
    proposed.hostToHost.transportProfileReference = 'vault:elsewhere';
    proposed.services[0].accountReference = 'BANORTE-CUSTOMERS-USD';
    proposed.reconciliation = { toleranceDays: 30 };
    const { groups, otherSections } = policyDifferences(treasuryConfiguration(), proposed);
    expect(otherSections.sort()).toEqual([
      'hostToHost',
      'reconciliation',
      'services'
    ]);
    expect(JSON.stringify({ groups, otherSections })).not.toContain('vault:');
  });

  it('reports an extra daily limit field moved to another classification', () => {
    const unclassified = daily();
    const customer = daily({ classification: 'CUSTOMER' });
    const extra = { futureLimit: 12 };
    const before = treasuryConfiguration({
      dailyLimits: [
        { ...unclassified, ...extra },
        customer
      ]
    });
    const after = treasuryConfiguration({
      dailyLimits: [
        unclassified,
        { ...customer, ...extra }
      ]
    });
    expect(policyDifferences(before, after)).toEqual({ groups: [], otherSections: ['dailyLimits'] });
  });

  it('normalizes unrestricted classification and keeps known daily limit changes out of other sections', () => {
    const unclassified = { ...daily(), futureLimit: 12 };
    const before = treasuryConfiguration({ dailyLimits: [
        unclassified,
        daily({ classification: 'CUSTOMER' })
      ] });
    const after = treasuryConfiguration({
      dailyLimits: [
        daily({ currencyCode: 'USD', classification: 'ENTITY' }),
        { ...unclassified, classification: undefined }
      ]
    });
    const { groups, otherSections } = policyDifferences(before, after);
    expect(groups.map(({ presence }) => presence)).toEqual([
      'added',
      'removed'
    ]);
    expect(otherSections).toEqual([]);
  });

  it('names a section that this app does not know', () => {
    expect(
      policyDifferences(treasuryConfiguration(), treasuryConfiguration({ laterSection: true })).otherSections
    ).toEqual(['laterSection']);
  });
});

describe('rules for service limits', () => {
  it('accepts consistent limits', () => {
    expect(serviceLimitErrors(limits(), true, 2)).toEqual({});
  });

  it.each([
    [
      { maximumBatchAmount: null },
      { maximumBatchAmount: 'required' }
    ],
    [
      { warningBatchAmount: '0' },
      { warningBatchAmount: 'amount' }
    ],
    [
      { warningBatchAmount: '1,500' },
      { warningBatchAmount: 'amount' }
    ],
    [
      { warningBatchAmount: '-5' },
      { warningBatchAmount: 'amount' }
    ],
    [
      { warningBatchAmount: '1e3' },
      { warningBatchAmount: 'amount' }
    ],
    [
      { warningBatchAmount: '1500.505' },
      { warningBatchAmount: 'precision' }
    ],
    [
      { warningBatchAmount: '1500.0000000' },
      { warningBatchAmount: 'precision' }
    ],
    [
      { maximumTransactionAmount: '2000.01' },
      { maximumTransactionAmount: 'aboveBatchMaximum' }
    ],
    [
      { warningBatchAmount: '2000.01' },
      { warningBatchAmount: 'aboveBatchMaximum' }
    ],
    [
      { ceilingBatchAmount: '1999.99' },
      { ceilingBatchAmount: 'belowMaximum', ceilingTransactionAmount: 'aboveBatchCeiling' }
    ],
    [
      { ceilingTransactionAmount: '6000.01' },
      { ceilingTransactionAmount: 'aboveBatchCeiling' }
    ],
    [
      { maximumBatchItems: 0 },
      { maximumBatchItems: 'count' }
    ],
    [
      { maximumBatchItems: NaN },
      { maximumBatchItems: 'count' }
    ],
    [
      { maximumBatchItems: 7 },
      { ceilingBatchItems: 'belowMaximum' }
    ]
  ] as [
    Partial<ServiceLimits>,
    object
  ][])('refuses %p', (changes, expected) => {
    expect(serviceLimitErrors(limits(changes), true, 2)).toEqual(expected);
  });

  it('asks for ceilings only where exceptions are allowed', () => {
    const open = limits({ ceilingTransactionAmount: null, ceilingBatchAmount: null, ceilingBatchItems: null });
    expect(serviceLimitErrors(open, false, 2)).toEqual({});
    expect(serviceLimitErrors(open, true, 2)).toEqual({
      ceilingTransactionAmount: 'ceilingRequired',
      ceilingBatchAmount: 'ceilingRequired',
      ceilingBatchItems: 'ceilingRequired'
    });
  });

  it('leaves the decimals to the server when the currency cannot be read', () => {
    expect(serviceLimitErrors(limits({ warningBatchAmount: '1500.505' }), true, null)).toEqual({});
  });
});

describe('rules for daily limits', () => {
  it.each([
    [
      {},
      {}
    ],
    [
      { currencyCode: '' },
      { currencyCode: 'required' }
    ],
    [
      { warningAmount: '10000.01' },
      { warningAmount: 'aboveMaximum' }
    ],
    [
      { ceilingAmount: '9999.99' },
      { ceilingAmount: 'belowMaximum' }
    ],
    [
      { maximumOperations: 61 },
      { ceilingOperations: 'belowMaximum' }
    ],
    [
      { maximumOperations: 1_000_000_000 },
      { maximumOperations: 'count', ceilingOperations: 'belowMaximum' }
    ]
  ] as [
    Partial<DailyLimit>,
    object
  ][])('checks %p', (changes, expected) => {
    expect(dailyLimitErrors(daily(changes), true, 2)).toEqual(expected);
  });

  it('allows one limit per currency and group', () => {
    const { dailyLimits } = treasuryConfiguration();
    expect(hasDuplicateDailyLimit(dailyLimits)).toBe(false);
    expect(
      hasDuplicateDailyLimit([
        ...dailyLimits,
        daily({ currencyCode: 'USD' })
      ])
    ).toBe(true);
  });

  it('needs a limit for all groups together in every currency that services pay in', () => {
    const configuration = treasuryConfiguration();
    const [
      mxn,
      entity
    ] = configuration.dailyLimits;
    expect(currenciesWithoutDailyLimit(configuration, configuration.dailyLimits)).toEqual([]);
    expect(currenciesWithoutDailyLimit(configuration, [mxn])).toEqual(['USD']);
    expect(currenciesWithoutDailyLimit(configuration, [entity])).toEqual([
      'MXN',
      'USD'
    ]);
  });
});
