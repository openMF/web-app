/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ScheduledReport, recipients, reportParameters, runResultLabel } from './scheduled-report.model';

const report = (values: Partial<ScheduledReport>): ScheduledReport => ({ id: 1, name: 'Daily', ...values });

describe('scheduled report', () => {
  it('reads the values the report runs with', () => {
    expect(reportParameters(report({ stretchyReportParamMap: '{"officeId":"1","currencyId":"-1"}' }))).toEqual([
      { name: 'officeId', value: '1' },
      { name: 'currencyId', value: '-1' }
    ]);
  });

  it.each([
    undefined,
    '',
    'null',
    'not json'
  ])('has no values for %p', (stretchyReportParamMap) => {
    expect(reportParameters(report({ stretchyReportParamMap }))).toEqual([]);
  });

  it('puts a space between the recipients', () => {
    expect(recipients(report({ emailRecipients: 'a@example.com, b@example.com,' }))).toBe(
      'a@example.com, b@example.com'
    );
  });

  it('has no result before the first run', () => {
    expect(runResultLabel(report({}))).toBe('');
    expect(runResultLabel(report({ previousRunStatus: 'Error' }))).toBe('labels.catalogs.Failed');
  });
});
