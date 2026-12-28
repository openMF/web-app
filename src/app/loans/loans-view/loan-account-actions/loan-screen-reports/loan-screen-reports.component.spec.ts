/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { environment } from 'environments/environment';
import { LoanScreenReportsComponent } from './loan-screen-reports.component';

/** Renders the page below a parent, as the app does, so only a page marked for check is refreshed. */
@Component({
  template: '<mifosx-loan-screen-reports [dataObject]="templates"></mifosx-loan-screen-reports>',
  imports: [LoanScreenReportsComponent]
})
class HostComponent {
  templates = [
    { id: 3, name: 'Statement' },
    { id: 4, name: 'Welcome letter' }
  ];
}

describe('LoanScreenReportsComponent', () => {
  const productionMode = environment.productionMode;

  let fixture: ComponentFixture<HostComponent>;
  let reports: Subject<string>[];
  let getReport: jest.Mock;

  beforeEach(() => {
    // The Print button is only on the page in production mode.
    environment.productionMode = true;
    reports = [];
    getReport = jest.fn(() => {
      reports.push(new Subject<string>());
      return reports[reports.length - 1];
    });
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '10' } }, pathFromRoot: [] } },
        { provide: LoansService, useValue: { getTemplateData: getReport } },
        { provide: LoanProductService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } }
      ]
    });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    environment.productionMode = productionMode;
  });

  const text = (): string => fixture.nativeElement.textContent;
  const printButton = (): HTMLButtonElement =>
    Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('button')).find((button) =>
      button.textContent.includes('labels.buttons.Print')
    );

  function generate(templateId: number) {
    const page = fixture.debugElement.query(By.directive(LoanScreenReportsComponent)).componentInstance;
    page.loanScreenReportForm.setValue({ templateId });
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
  }

  function answer(report: Subject<string>, html: string) {
    report.next(html);
    fixture.detectChanges();
  }

  it('enables Print when the report arrives', () => {
    generate(3);
    expect(getReport).toHaveBeenCalledWith(3, '10');
    expect(printButton().disabled).toBe(true);

    answer(reports[0], '<p>Statement for Asha Rao</p>');

    expect(text()).toContain('Statement for Asha Rao');
    expect(printButton().disabled).toBe(false);
  });

  it('keeps the newest report when an older one arrives late', () => {
    generate(3);
    generate(4);

    answer(reports[1], '<p>Welcome letter</p>');
    answer(reports[0], '<p>Statement for Asha Rao</p>');

    expect(text()).toContain('Welcome letter');
    expect(text()).not.toContain('Statement for Asha Rao');
  });
});
