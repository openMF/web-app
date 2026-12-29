/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';

import type { EnrollmentDashboardStageName, EnrollmentFileIndexEntry } from 'app/tasks/enrollment-dashboard.models';

export interface EnrollmentStageDefinition {
  name: EnrollmentDashboardStageName;
  id: string;
  label: string;
  /** Role in charge when the CRM names no officer or role. */
  responsible: string;
}

/** The four enrollment stages, in order. */
export const ENROLLMENT_STAGES: EnrollmentStageDefinition[] = [
  {
    name: 'COMMERCIAL_REGISTRATION',
    id: 'registration',
    label: extract('enrollmentStatus.stages.registration'),
    responsible: extract('enrollmentStatus.responsible.commercialExecutive')
  },
  {
    name: 'BIOMETRICS_KYC',
    id: 'kyc',
    label: extract('enrollmentStatus.stages.kyc'),
    responsible: extract('enrollmentStatus.responsible.systemCompliance')
  },
  {
    name: 'COMPLIANCE',
    id: 'compliance',
    label: extract('enrollmentStatus.stages.compliance'),
    responsible: extract('enrollmentStatus.responsible.complianceAml')
  },
  {
    name: 'ACTIVATION',
    id: 'activation',
    label: extract('enrollmentStatus.stages.activation'),
    responsible: extract('enrollmentStatus.responsible.operations')
  }
];

export const ENROLLMENT_SYSTEM_LABELS: Record<NonNullable<EnrollmentFileIndexEntry['system']> | 'TWENTY_CRM', string> =
  {
    DIDIT: extract('enrollmentStatus.systems.DIDIT'),
    SYNTAGE: extract('enrollmentStatus.systems.SYNTAGE'),
    CREDIT_BUREAU: extract('enrollmentStatus.systems.CREDIT_BUREAU'),
    MIFIEL: extract('enrollmentStatus.systems.MIFIEL'),
    MIFOS_X: extract('enrollmentStatus.systems.MIFOS_X'),
    REPOSITORY: extract('enrollmentStatus.systems.REPOSITORY'),
    TWENTY_CRM: extract('enrollmentStatus.systems.TWENTY_CRM')
  };

/** How a status is shown; always as text with an icon, never by color alone. */
export interface EnrollmentStatusChip {
  label: string;
  tone: 'success' | 'warning' | 'error' | 'neutral';
  icon: string;
}

export const ENROLLMENT_NOT_AVAILABLE: EnrollmentStatusChip = {
  label: extract('enrollmentStatus.notAvailable'),
  tone: 'neutral',
  icon: 'help_outline'
};

export const ENROLLMENT_FILE_STATUS_CHIPS: Record<'COMPLETE' | 'MISSING_ITEMS' | 'UNKNOWN', EnrollmentStatusChip> = {
  COMPLETE: { label: extract('enrollmentStatus.fileIndex.complete'), tone: 'success', icon: 'check_circle' },
  MISSING_ITEMS: {
    label: extract('enrollmentStatus.fileIndex.missingItems'),
    tone: 'warning',
    icon: 'error_outline'
  },
  UNKNOWN: ENROLLMENT_NOT_AVAILABLE
};
