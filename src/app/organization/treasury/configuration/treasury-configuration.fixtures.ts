/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ConfigurationVersion, ServiceLimits, TreasuryConfiguration } from './treasury-policy.models';

const LIMITS: ServiceLimits = {
  maximumTransactionAmount: '1000',
  maximumBatchAmount: '2000',
  warningBatchAmount: '1500.5',
  maximumBatchItems: 3,
  ceilingTransactionAmount: '5000',
  ceilingBatchAmount: '6000',
  ceilingBatchItems: 6
};

/** The synthetic configuration of the plugin's own tests, shortened. Not a suggestion for any institution. */
export function treasuryConfiguration(changes: Partial<TreasuryConfiguration> = {}): TreasuryConfiguration {
  return {
    schemaVersion: 1,
    treasuryEnabled: true,
    businessTimezone: 'America/Mexico_City',
    currencies: [
      'MXN',
      'USD'
    ],
    hostToHost: {
      enabled: true,
      environment: 'TEST',
      transportProfileReference: 'vault:treasury/test/transport',
      encryptionKeyReference: 'vault:treasury/test/bank-public',
      signingKeyReference: 'vault:treasury/test/signing',
      certificateReference: 'vault:treasury/test/certificate'
    },
    dailyBatch: { enabled: true, cutoffTime: '12:00', authorizationDeadline: '13:45', transmissionTime: '14:00' },
    accounts: [
      { reference: 'BANORTE-CUSTOMERS', currencyCode: 'MXN' },
      { reference: 'BANORTE-CUSTOMERS-USD', currencyCode: 'USD' }
    ],
    services: [
      {
        code: 'CUSTOMER_PAYMENTS',
        classification: 'CUSTOMER',
        channel: 'BANORTE',
        accountReference: 'BANORTE-CUSTOMERS',
        limits: { ...LIMITS }
      },
      {
        code: 'CUSTOMER_PAYMENTS_USD',
        classification: 'CUSTOMER',
        channel: 'BANORTE',
        accountReference: 'BANORTE-CUSTOMERS-USD',
        limits: { ...LIMITS }
      }
    ],
    classificationRules: [{ id: 'WITHDRAWAL', sourceSystem: 'CORE', transactionType: 'CUSTOMER_WITHDRAWAL' }],
    dailyLimits: [
      {
        currencyCode: 'MXN',
        classification: null,
        warningAmount: '9000',
        maximumAmount: '10000',
        maximumOperations: 50,
        ceilingAmount: '12000',
        ceilingOperations: 60
      },
      {
        currencyCode: 'MXN',
        classification: 'ENTITY',
        warningAmount: '2500',
        maximumAmount: '3000',
        maximumOperations: 20,
        ceilingAmount: '4000',
        ceilingOperations: 25
      },
      {
        currencyCode: 'USD',
        classification: null,
        warningAmount: '3000',
        maximumAmount: '4000',
        maximumOperations: 50,
        ceilingAmount: '5000',
        ceilingOperations: 60
      }
    ],
    authorization: { policyReference: 'TEST-POLICY-1', limitExceeded: 'EXCEPTION_APPROVAL' },
    stp: { enabled: true, environment: 'TEST', profileReference: 'vault:treasury/test/stp' },
    reconciliation: { toleranceDays: 2 },
    ...changes
  };
}

export function configurationVersion(
  version: number,
  changes: Partial<ConfigurationVersion> = {}
): ConfigurationVersion {
  return {
    version,
    status: 'APPROVED',
    configuration: treasuryConfiguration(),
    configurationHash: `hash-${version}`,
    makerId: 4,
    submittedAt: '2026-12-28T10:00:00Z',
    checkerId: 5,
    decidedAt: '2026-12-28T11:00:00Z',
    reason: null,
    ...changes
  };
}

/** A proposal that only raises the largest batch of the first service. */
export function pendingProposal(version: number, changes: Partial<ConfigurationVersion> = {}): ConfigurationVersion {
  const configuration = treasuryConfiguration();
  configuration.services[0].limits.maximumBatchAmount = '3000';
  return configurationVersion(version, {
    status: 'PENDING_APPROVAL',
    configuration,
    checkerId: null,
    decidedAt: null,
    ...changes
  });
}
