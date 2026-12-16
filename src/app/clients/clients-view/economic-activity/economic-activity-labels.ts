/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { WriteFailure } from './economic-activity-write';

// Keys that templates build at run time, listed here so `translations:extract` keeps them.
extract([
  'labels.economicActivity.legacy.status.ALREADY_SELECTED',
  'labels.economicActivity.legacy.status.NO_DATA',
  'labels.economicActivity.legacy.status.UNAVAILABLE',
  'labels.economicActivity.legacy.status.UNMAPPED',
  'labels.economicActivity.legacy.status.AMBIGUOUS',
  'labels.economicActivity.legacy.status.MAPPED',
  'labels.economicActivity.legacy.fields.occupation',
  'labels.economicActivity.legacy.fields.industryClass',
  'labels.economicActivity.legacy.fields.employerName',
  'labels.economicActivity.legacy.fields.workPhone',
  'labels.economicActivity.legacy.fields.economicDependents',
  'labels.economicActivity.risk.transactionalStatus.SOURCE_UNAVAILABLE',
  'labels.economicActivity.risk.transactionalStatus.MISSING',
  'labels.economicActivity.risk.transactionalStatus.UNMAPPED',
  'labels.economicActivity.risk.transactionalStatus.UNKNOWN',
  'errors.economicActivity.save.fields.occupationId',
  'errors.economicActivity.save.fields.industryClassCode',
  'errors.economicActivity.save.fields.employerName',
  'errors.economicActivity.save.fields.seniorityId',
  'errors.economicActivity.save.fields.workPhone',
  'errors.economicActivity.save.fields.economicDependents'
]);

/** The message for a save or acknowledgement that did not complete. */
export const WRITE_FAILURE_MESSAGES: Record<WriteFailure, string> = {
  stale: extract('errors.economicActivity.save.stale'),
  blocked: extract('errors.economicActivity.save.blocked'),
  forbidden: extract('errors.economicActivity.save.forbidden'),
  invalid: extract('errors.economicActivity.save.invalid'),
  ineligible: extract('errors.economicActivity.save.ineligible'),
  notFound: extract('errors.economicActivity.save.notFound'),
  policyUnavailable: extract('errors.economicActivity.save.policyUnavailable'),
  uncertain: extract('errors.economicActivity.save.uncertain'),
  failed: extract('errors.economicActivity.save.failed')
};

/** The message for an acknowledgement that did not complete; a stale read names the reload. */
export const ACKNOWLEDGE_FAILURE_MESSAGES: Record<WriteFailure, string> = {
  ...WRITE_FAILURE_MESSAGES,
  stale: extract('errors.economicActivity.acknowledge.stale'),
  uncertain: extract('errors.economicActivity.acknowledge.uncertain'),
  failed: extract('errors.economicActivity.acknowledge.failed')
};
