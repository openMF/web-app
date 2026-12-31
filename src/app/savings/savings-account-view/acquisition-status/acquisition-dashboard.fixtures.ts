/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import type {
  AcquisitionBoard,
  AcquisitionDashboard,
  AcquisitionFileIndex,
  AcquisitionJourneyStage,
  AcquisitionRequirement,
  AcquisitionTransaction
} from '../../models/acquisition-board.model';

/** Synthetic v1.3 boards for the unit and browser tests, after the two mockups of the specification. */

const PROOF_REASON = 'Proof of address is 5 months old; the maximum is 3';

export function journeyStage(
  code: AcquisitionJourneyStage['code'],
  changes: Partial<AcquisitionJourneyStage> = {}
): AcquisitionJourneyStage {
  return {
    code,
    status: 'PENDING',
    source:
      code === 'ACTIVATION'
        ? 'TWENTY_CRM_AND_MIFOS_X'
        : code === 'DEPOSIT' || code === 'WITHDRAWAL'
          ? 'MIFOS_X'
          : 'TWENTY_CRM',
    enteredAt: null,
    completedAt: null,
    durationMinutes: null,
    durationDays: null,
    lastActionAt: null,
    lastAction: null,
    aging: null,
    responsibleOfficer: null,
    responsibleDepartment: null,
    pendingRequirements: null,
    actionRequiredReason: null,
    sourceReference: null,
    ...changes
  };
}

const firstDeposit: AcquisitionTransaction = {
  transactionId: 501,
  type: 'DEPOSIT',
  transactionDate: '2026-12-10',
  recordedAt: '2026-12-10T17:42:00Z',
  occurredAt: '2026-12-10T17:42:00Z',
  amount: '20000.000000',
  runningBalance: '20000.000000',
  channel: 'TELLER',
  paymentType: null,
  teller: 'Caja Sur',
  cashier: 'M. Ortiz',
  branch: 'South'
};
const firstWithdrawal: AcquisitionTransaction = {
  ...firstDeposit,
  transactionId: 502,
  type: 'WITHDRAWAL',
  transactionDate: '2026-12-14',
  recordedAt: '2026-12-14T22:05:00Z',
  occurredAt: '2026-12-14T22:05:00Z',
  amount: '2000.000000',
  runningBalance: '18000.000000'
};

/** An UltraTasas investment of an individual whose proof of address is too old. */
export const pendingDashboard: AcquisitionDashboard = {
  sourceStatus: 'AVAILABLE',
  sourceObservedAt: '2026-12-16T16:00:00Z',
  crmState: 'ACTION_REQUIRED',
  status: 'IN_PROGRESS',
  currentStage: 'COMPLIANCE',
  applicationId: 'SOL-26-05031',
  maskedIdHash: 'e81b…07c4',
  originatingCreditApplicationId: 'SOL-26-03980',
  account: {
    accountNumber: '000000047',
    productName: 'UltraTasas',
    depositType: 'FIXED_DEPOSIT',
    status: 'SUBMITTED_AND_PENDING_APPROVAL',
    activatedOn: null,
    activatedBy: null,
    branch: 'South',
    assignedExecutive: 'Luis Torres',
    legalForm: 'PERSON',
    currencyCode: 'MXN',
    balance: '0.000000',
    availableBalance: '0.000000'
  },
  stages: [
    journeyStage('ONBOARDING', {
      status: 'COMPLETED',
      enteredAt: '2026-12-04T16:20:00Z',
      completedAt: '2026-12-05T19:15:00Z',
      durationMinutes: 1615,
      responsibleOfficer: 'Luis Torres',
      sourceReference: 'SOL-26-05031'
    }),
    journeyStage('COMPLIANCE', {
      status: 'ACTION_REQUIRED',
      enteredAt: '2026-12-05T19:16:00Z',
      lastActionAt: '2026-12-09T15:40:00Z',
      lastAction: 'Proof of address rejected',
      aging: { days: 7, trafficLight: 'ORANGE', source: 'TWENTY_CRM_TIMELINE' },
      responsibleOfficer: 'Orchestrator',
      responsibleDepartment: 'Compliance',
      pendingRequirements: ['Recent proof of address'],
      actionRequiredReason: PROOF_REASON,
      sourceReference: 'SOL-26-05031'
    }),
    journeyStage('APPROVAL'),
    journeyStage('ACTIVATION'),
    journeyStage('DEPOSIT'),
    journeyStage('WITHDRAWAL')
  ],
  requirements: [
    {
      document: 'IDENTIFICATION',
      required: true,
      status: 'VALIDATED',
      validatedAt: '2026-12-06T17:02:00Z',
      reason: null
    },
    {
      document: 'TAX_CERTIFICATE',
      required: true,
      status: 'VALIDATED',
      validatedAt: '2026-12-08T15:38:00Z',
      reason: null
    },
    {
      document: 'PROOF_OF_ADDRESS',
      required: true,
      status: 'ACTION_REQUIRED',
      validatedAt: null,
      reason: PROOF_REASON
    },
    { document: 'BANK_STATEMENTS', required: false, status: 'OPTIONAL', validatedAt: null, reason: null }
  ],
  timeline: [
    {
      occurredAt: '2026-12-09T15:40:00Z',
      stage: 'COMPLIANCE',
      type: 'ACTION_REQUIRED',
      document: 'PROOF_OF_ADDRESS',
      actor: 'Orchestrator',
      department: 'Compliance',
      humanDecision: false,
      reason: PROOF_REASON,
      source: 'TWENTY_CRM',
      transactionId: null,
      amount: null
    },
    {
      occurredAt: '2026-12-04T16:20:00Z',
      stage: 'ONBOARDING',
      type: 'OFFER_ACCEPTED',
      document: null,
      actor: 'Luis Torres',
      department: null,
      humanDecision: false,
      reason: null,
      source: 'TWENTY_CRM',
      transactionId: null,
      amount: null
    }
  ],
  operations: {
    currencyCode: 'MXN',
    depositCount: 0,
    withdrawalCount: 0,
    totalDeposits: '0',
    totalWithdrawals: '0',
    firstDeposit: null,
    firstWithdrawal: null,
    recent: [],
    daysFromOnboardingToFirstDeposit: null
  },
  fileIndexSummary: { status: 'MISSING_ITEMS', indexedCount: 2, requiredCount: 3, missingCount: 1 },
  retention: { periodYears: null, policyReference: null }
};

/** A Wallet whose six stages are completed. */
export const completedDashboard: AcquisitionDashboard = {
  ...pendingDashboard,
  crmState: 'WON',
  status: 'COMPLETED',
  currentStage: null,
  applicationId: 'SOL-26-04702',
  maskedIdHash: '3f9c…b521',
  originatingCreditApplicationId: null,
  account: {
    ...pendingDashboard.account,
    accountNumber: '000000031',
    productName: 'Wallet',
    depositType: 'SAVINGS',
    status: 'ACTIVE',
    activatedOn: '2026-12-08',
    activatedBy: 'operations',
    balance: '18000.000000',
    availableBalance: '18000.000000'
  },
  stages: [
    journeyStage('ONBOARDING', {
      status: 'COMPLETED',
      enteredAt: '2026-12-01T15:30:00Z',
      completedAt: '2026-12-02T18:10:00Z',
      durationMinutes: 1600
    }),
    journeyStage('COMPLIANCE', {
      status: 'COMPLETED',
      enteredAt: '2026-12-02T18:11:00Z',
      completedAt: '2026-12-04T23:25:00Z',
      durationMinutes: 3194
    }),
    journeyStage('APPROVAL', {
      status: 'COMPLETED',
      enteredAt: '2026-12-04T23:26:00Z',
      completedAt: '2026-12-08T16:02:00Z',
      durationMinutes: 5316,
      responsibleOfficer: 'R. Salas',
      responsibleDepartment: 'Internal control'
    }),
    journeyStage('ACTIVATION', {
      status: 'COMPLETED',
      enteredAt: '2026-12-08T16:02:00Z',
      completedAt: '2026-12-08',
      durationDays: 0,
      sourceReference: '000000031'
    }),
    journeyStage('DEPOSIT', {
      status: 'COMPLETED',
      enteredAt: '2026-12-08',
      completedAt: '2026-12-10T17:42:00Z',
      durationDays: 2,
      responsibleOfficer: 'M. Ortiz',
      sourceReference: '501'
    }),
    journeyStage('WITHDRAWAL', {
      status: 'COMPLETED',
      enteredAt: '2026-12-10T17:42:00Z',
      completedAt: '2026-12-14T22:05:00Z',
      durationMinutes: 6023,
      responsibleOfficer: 'M. Ortiz',
      sourceReference: '502'
    })
  ],
  requirements: pendingDashboard.requirements.map((requirement) =>
    requirement.document === 'PROOF_OF_ADDRESS'
      ? { ...requirement, status: 'VALIDATED', validatedAt: '2026-12-04T23:25:00Z', reason: null }
      : requirement
  ),
  timeline: [
    {
      occurredAt: '2026-12-14T22:05:00Z',
      stage: 'WITHDRAWAL',
      type: 'WITHDRAWAL',
      document: null,
      actor: 'M. Ortiz',
      department: null,
      humanDecision: false,
      reason: null,
      source: 'MIFOS_X',
      transactionId: 502,
      amount: '2000.000000'
    },
    {
      occurredAt: '2026-12-10T17:42:00Z',
      stage: 'DEPOSIT',
      type: 'FIRST_DEPOSIT',
      document: null,
      actor: 'M. Ortiz',
      department: null,
      humanDecision: false,
      reason: null,
      source: 'MIFOS_X',
      transactionId: 501,
      amount: '20000.000000'
    },
    {
      occurredAt: '2026-12-08',
      stage: 'ACTIVATION',
      type: 'ACCOUNT_ACTIVATED',
      document: null,
      actor: 'operations',
      department: null,
      humanDecision: false,
      reason: null,
      source: 'MIFOS_X',
      transactionId: null,
      amount: null
    },
    {
      occurredAt: '2026-12-05T19:40:00Z',
      stage: 'APPROVAL',
      type: 'HUMAN_REVIEW',
      document: null,
      actor: 'R. Salas',
      department: 'Internal control',
      humanDecision: true,
      reason: null,
      source: 'TWENTY_CRM',
      transactionId: null,
      amount: null
    }
  ],
  operations: {
    currencyCode: 'MXN',
    depositCount: 1,
    withdrawalCount: 1,
    totalDeposits: '20000.000000',
    totalWithdrawals: '2000.000000',
    firstDeposit,
    firstWithdrawal,
    recent: [
      firstWithdrawal,
      firstDeposit
    ],
    daysFromOnboardingToFirstDeposit: 9
  },
  fileIndexSummary: { status: 'COMPLETE', indexedCount: 6, requiredCount: 6, missingCount: 0 }
};

/** What the backend sends when Twenty CRM gives no current Opportunity: only the account and its transactions. */
export function withoutCrm(
  sourceStatus: AcquisitionDashboard['sourceStatus'],
  dashboard: AcquisitionDashboard = completedDashboard
): AcquisitionDashboard {
  return {
    ...dashboard,
    sourceStatus,
    sourceObservedAt: sourceStatus === 'STALE' ? '2026-12-16T15:40:00Z' : null,
    crmState: null,
    status: 'UNKNOWN',
    currentStage: null,
    applicationId: null,
    maskedIdHash: null,
    originatingCreditApplicationId: null,
    stages: dashboard.stages.map((stage) =>
      stage.source === 'MIFOS_X' ? stage : journeyStage(stage.code, { status: 'UNAVAILABLE' })
    ),
    requirements: dashboard.requirements.map((requirement): AcquisitionRequirement => ({
      ...requirement,
      status: 'UNAVAILABLE',
      validatedAt: null,
      reason: null
    })),
    timeline: dashboard.timeline.filter((event) => event.source === 'MIFOS_X'),
    operations: { ...dashboard.operations, daysFromOnboardingToFirstDeposit: null },
    fileIndexSummary: null
  };
}

/** The v1.2 fields are still part of the response; the v1.3 dashboard does not read them. */
export function boardOf(dashboard: AcquisitionDashboard | undefined, accountId = 87): AcquisitionBoard {
  return {
    clientId: 90,
    accountId,
    prospectId: null,
    currentStage: 'ONBOARDING',
    stages: [{ code: 'ONBOARDING', name: 'ONBOARDING', status: 'CURRENT', completedOn: null, details: null }],
    dashboard
  };
}

export const pendingFileIndex: AcquisitionFileIndex = {
  applicationId: 'SOL-26-05031',
  status: 'MISSING_ITEMS',
  indexedCount: 2,
  requiredCount: 3,
  missingCount: 1,
  entries: [
    {
      document: 'IDENTIFICATION',
      stage: 'COMPLIANCE',
      system: 'DIDIT',
      externalId: 'did_e81b07c4',
      custodian: 'Compliance',
      status: 'INDEXED'
    },
    {
      document: 'TAX_CERTIFICATE',
      stage: 'COMPLIANCE',
      system: 'SYNTAGE',
      externalId: 'syn_e81b11',
      custodian: 'Compliance',
      status: 'INDEXED'
    },
    {
      document: 'PROOF_OF_ADDRESS',
      stage: 'COMPLIANCE',
      system: 'DIDIT',
      externalId: null,
      custodian: 'Compliance',
      status: 'MISSING'
    },
    {
      document: 'BANK_STATEMENTS',
      stage: 'COMPLIANCE',
      system: null,
      externalId: null,
      custodian: null,
      status: 'OPTIONAL'
    },
    {
      document: 'INTERNAL_CONTROL_APPROVAL',
      stage: 'APPROVAL',
      system: 'REPOSITORY',
      externalId: null,
      custodian: 'Internal control',
      status: 'NOT_YET_REQUIRED'
    },
    {
      document: 'SIGNED_CONTRACT',
      stage: 'APPROVAL',
      system: 'MIFIEL',
      externalId: null,
      custodian: 'Legal',
      status: 'NOT_YET_REQUIRED'
    },
    {
      document: 'ACCOUNT_RECORD',
      stage: 'ACTIVATION',
      system: 'MIFOS_X',
      externalId: null,
      custodian: 'Operations',
      status: 'NOT_YET_REQUIRED'
    }
  ],
  accessLog: [
    { accessedAt: '2026-12-16T16:00:05Z', user: 'A. Vega', role: 'Compliance', resource: 'FILE_INDEX' }
  ]
};
