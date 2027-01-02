/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { TranslateModule } from '@ngx-translate/core';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { of } from 'rxjs';
import { ScheduledReport } from '../scheduled-report.model';
import { ViewScheduledReportComponent } from './view-scheduled-report.component';

describe('ViewScheduledReportComponent', () => {
  const text = (scheduledReport: ScheduledReport): string => {
    TestBed.configureTestingModule({
      imports: [
        ViewScheduledReportComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        FaIconLibrary,
        { provide: ActivatedRoute, useValue: { data: of({ scheduledReport }) } },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: Dates, useValue: { angularToMomentFormat: () => '[at] X', getMomentLocale: () => 'en' } }
      ]
    });
    const fixture = TestBed.createComponent(ViewScheduledReportComponent);
    fixture.detectChanges();
    return fixture.nativeElement.textContent.replace(/\s+/g, ' ');
  };

  it('shows why the previous run failed', () => {
    const page = text({
      id: 1,
      name: 'Arrears',
      previousRunDateTime: 1799100000,
      previousRunStatus: 'error',
      previousRunErrorMessage: 'The mail server refused the connection',
      numberOfRuns: 4,
      stretchyReportParamMap: '{"officeId":"1"}',
      emailAttachmentFileFormat: { id: 2, value: 'pdf' }
    });
    expect(page).toContain('labels.inputs.Previous Runat 1799100000');
    expect(page).toContain('labels.catalogs.Failed');
    expect(page).toContain('The mail server refused the connection');
    expect(page).toContain('labels.inputs.Number of Runs4');
    expect(page).toContain('officeId: 1');
    expect(page).toContain('PDF');
  });

  it('leaves out the previous run of a report that did not run yet', () => {
    const page = text({ id: 2, name: 'New' });
    expect(page).not.toContain('labels.inputs.Previous Run');
    expect(page).not.toContain('labels.inputs.Error Message');
    expect(page).toContain('labels.inputs.Number of Runs0');
  });
});
