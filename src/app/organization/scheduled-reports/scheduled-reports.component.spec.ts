/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { Dates } from 'app/core/utils/dates';
import { OrganizationService } from '../organization.service';
import { ScheduledReport } from './scheduled-report.model';
import { ScheduledReportsComponent } from './scheduled-reports.component';

const REPORTS: ScheduledReport[] = [
  {
    id: 1,
    name: 'Arrears for managers',
    recurrence: 'FREQ=DAILY;INTERVAL=1',
    emailRecipients: 'a@example.com,b@example.com',
    emailSubject: 'Arrears',
    stretchyReport: { id: 5, reportName: 'Portfolio at Risk' },
    nextRunDateTime: 1799200000,
    previousRunDateTime: 1799100000,
    previousRunStatus: 'success',
    isActive: true
  },
  {
    id: 2,
    name: 'Client count',
    stretchyReport: { id: 1, reportName: 'Client Listing' },
    nextRunDateTime: 1799000000,
    previousRunStatus: 'error',
    isActive: false
  }
];

describe('ScheduledReportsComponent', () => {
  const create = () =>
    createListPage(ScheduledReportsComponent, [
      { provide: OrganizationService, useValue: { getScheduledReports: () => of(REPORTS) } },
      {
        provide: Dates,
        useValue: { angularToMomentFormat: () => '[at] X', getMomentLocale: () => 'en' }
      }
    ]);

  it('shows the reports with their schedule and the result of the previous run', () => {
    expect(create().rows()).toEqual([
      [
        'Arrears for managers',
        'Portfolio at Risk',
        'labels.meetingSchedule.rules.daily',
        'at 1799200000',
        'labels.catalogs.Success',
        'labels.inputs.Active'
      ],
      [
        'Client count',
        'Client Listing',
        'labels.catalogs.Once',
        'at 1799000000',
        'labels.catalogs.Failed',
        'labels.catalogs.Inactive'
      ]
    ]);
  });

  it('sorts by the time of the next run', () => {
    const page = create();
    page.sort('labels.inputs.Next Run');
    expect(page.names()).toEqual([
      'Client count',
      'Arrears for managers'
    ]);
  });

  it('shows who receives the email', () => {
    const page = create();
    page.select('Arrears for managers');
    expect(page.details()).toContain('labels.inputs.Email Recipients: a@example.com, b@example.com');
  });

  it('does not offer to create, edit or delete, because there are no pages for it yet', () => {
    const page = create();
    page.select('Client count');
    const names = Array.from(page.element.querySelectorAll('button')).map(
      (button) => page.text(button) + (button.getAttribute('aria-label') ?? '')
    );
    expect(names.filter((name) => /Create|Edit|Delete/.test(name))).toEqual([]);
    expect(page.button('labels.buttons.View')).toBeDefined();
  });
});
