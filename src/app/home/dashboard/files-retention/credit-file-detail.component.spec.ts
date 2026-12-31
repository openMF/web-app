/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, Subject, of } from 'rxjs';
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { transitionFixture } from '../operations-dashboard/financial-panel.fixtures';
import { Loaded, OperationsDataService } from '../operations-dashboard/operations-data.service';
import { PanelHistory, readHistory } from '../operations-dashboard/operations-task.model';
import { CreditFileDetailComponent } from './credit-file-detail.component';
import { RegulatoryFile, readRegulatoryFile } from './regulatory-file.model';
import { applicationFixture, fileFixture } from './regulatory.fixtures';

describe('CreditFileDetailComponent', () => {
  let fixture: ComponentFixture<CreditFileDetailComponent>;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let file: jest.Mock<Observable<Loaded<RegulatoryFile>>, [string]>;
  let history: jest.Mock<Observable<Loaded<PanelHistory>>, [string]>;
  let openLoan: jest.Mock;
  let openProspect: jest.Mock;
  let route: (string | number)[] | null;
  let scopes: BehaviorSubject<string>;

  const element = (): HTMLElement => fixture.nativeElement;
  const text = (selector?: string) =>
    (selector ? element().querySelector(selector) : element())!.textContent!.replace(/\s+/g, ' ');
  const loaded = (value: Record<string, unknown>) => ({ state: 'ready', data: readRegulatoryFile(value)! }) as const;

  beforeEach(() => {
    scopes = new BehaviorSubject('user-a');
    params = new BehaviorSubject(convertToParamMap({ fileKey: 'LOAN-877' }));
    route = [
      '/clients',
      77,
      'loans-accounts',
      877
    ];
    file = jest.fn((key: string) => of(loaded(key.startsWith('CRM-') ? applicationFixture() : fileFixture())));
    history = jest.fn((taskKey: string) =>
      of({
        state: 'ready',
        data: readHistory(
          {
            taskKey,
            complete: false,
            completeness: [{ source: 'm_loan', status: 'PARTIAL' }],
            transitions: [
              transitionFixture({
                taskKey,
                type: 'LOAN_DISBURSED',
                actionDescription: 'Loan disbursed',
                occurredOn: '2026-01-15T00:00:00Z',
                timestampPrecision: 'DATE',
                responsible: 'synthetic.teller'
              }),
              transitionFixture({
                taskKey,
                type: 'CRM_HUMAN_DECISION',
                actionDescription: 'Committee decision: APPROVED',
                responsible: 'Synthetic Committee'
              }),
              transitionFixture({
                taskKey,
                type: 'LOAN_CLOSED',
                actionDescription: 'Loan closed',
                occurredOn: '2026-12-15T00:00:00Z',
                timestampPrecision: 'DATE',
                responsible: null
              })
            ]
          },
          taskKey
        )!
      } as const)
    );
    openLoan = jest.fn(() => of({}));
    openProspect = jest.fn(() => of({}));
    TestBed.configureTestingModule({
      imports: [
        CreditFileDetailComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        {
          provide: LoansService,
          useValue: { getCreditOriginationFileIndex: openLoan, getCreditProspectFileIndex: openProspect }
        },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm', language: { code: 'en' } }
        },
        {
          provide: OperationsDataService,
          useValue: {
            regulatoryFile: file,
            history,
            scope: () => scopes.value,
            scopeChanges: () => scopes,
            today: () => '2026-12-18',
            fileRoute: () => route
          }
        }
      ]
    });
  });

  function show(): void {
    fixture = TestBed.createComponent(CreditFileDetailComponent);
    fixture.detectChanges();
  }

  it('shows the header of the credit without opening its file', () => {
    show();
    expect(file).toHaveBeenCalledWith('LOAN-877');
    expect(history).toHaveBeenCalledWith('LOAN-877');
    const header = text('.header-card');
    for (const part of [
      'Synthetic Settled',
      'SOL-26-00877',
      'b7e4…2c90',
      '000000877',
      'Simple credit',
      'South',
      'filesRetention.creditStatuses.SETTLED',
      'creditOrigination.regulatory.retention.active'
    ]) expect(header).toContain(part);
    // Reading the index is a logged consultation, so it waits for the user.
    expect(openLoan).not.toHaveBeenCalled();
    expect(text('mifosx-credit-file-retention')).toContain('15 December 2036');
  });

  it('opens the audited index with what the user declares', () => {
    show();
    element().querySelector<HTMLButtonElement>('.open-index button')!.click();
    expect(openLoan).toHaveBeenCalledTimes(1);
    expect(openLoan).toHaveBeenCalledWith(877, {});
    expect(openProspect).not.toHaveBeenCalled();
  });

  it('opens the file of an application without a loan by its Application ID', () => {
    params.next(convertToParamMap({ fileKey: 'CRM-SOL-26-00900' }));
    route = null;
    show();
    expect(text('.header-card')).toContain('filesRetention.noLoan');
    expect(text('.header-card')).toContain('filesRetention.notReported');
    expect(element().querySelector('.header-card a')).toBeNull();
    element().querySelector<HTMLButtonElement>('.open-index button')!.click();
    expect(openProspect).toHaveBeenCalledWith('SOL-26-00900', {});
  });

  it('lists recorded events, newest first, and tells the calculated date apart', () => {
    show();
    const events = Array.from(element().querySelectorAll('.timeline li')).map((item) =>
      item.textContent!.replace(/\s+/g, ' ')
    );
    expect(events).toHaveLength(4);
    expect(events[0]).toContain('filesRetention.calculated');
    expect(events[1]).toContain('filesRetention.loanClosed');
    expect(events[1]).toContain('15 December 2026');
    expect(events[2]).toContain('Committee decision: APPROVED');
    expect(events[2]).toContain('operations.humanDecision');
    expect(events[3]).toContain('15 January 2026');
    expect(element().querySelectorAll('.timeline .calculated')).toHaveLength(1);
    expect(text('.timeline-card')).toContain('filesRetention.timelinePartial');
  });

  it.each([
    [
      'forbidden',
      'filesRetention.forbidden'
    ],
    [
      'unavailable',
      'filesRetention.fileUnavailable'
    ],
    [
      'error',
      'filesRetention.fileError'
    ]
  ] as const)('shows nothing of the credit when it is %s', (state, message) => {
    file.mockReturnValue(of({ state }));
    show();
    expect(text()).toContain(message);
    expect(element().querySelector('mat-card')).toBeNull();
    expect(text()).not.toContain('Synthetic');
  });

  it('does not ask the server for a key that names no file', () => {
    params.next(convertToParamMap({ fileKey: 'CRM-../../clients/1' }));
    show();
    expect(file).not.toHaveBeenCalled();
    expect(history).not.toHaveBeenCalled();
    expect(text()).toContain('filesRetention.fileUnavailable');
  });

  it('refreshes every minute without opening the index again', fakeAsync(() => {
    show();
    element().querySelector<HTMLButtonElement>('.open-index button')!.click();
    tick(60_000);
    fixture.detectChanges();
    expect(file).toHaveBeenCalledTimes(2);
    expect(openLoan).toHaveBeenCalledTimes(1);

    file.mockReturnValue(of({ state: 'error' }));
    tick(60_000);
    fixture.detectChanges();
    expect(text()).toContain('filesRetention.fileStale');
    expect(text('.header-card')).toContain('Synthetic Settled');
    fixture.destroy();
  }));

  it('drops the previous credit as soon as another one is requested', () => {
    show();
    file.mockReturnValue(of({ state: 'unavailable' }));
    params.next(convertToParamMap({ fileKey: 'LOAN-878' }));
    fixture.detectChanges();
    expect(text()).not.toContain('Synthetic Settled');
    expect(text()).toContain('filesRetention.fileUnavailable');
  });

  it('drops the file, its open index and the running reads when another tab signs in as someone else', () => {
    openLoan.mockReturnValue(
      of({ creditApplicationId: 877, applicationId: 'SOL-26-00877', status: 'COMPLETE', entries: [], accessLog: [] })
    );
    show();
    const running = new Subject<Loaded<RegulatoryFile>>();
    file.mockReturnValueOnce(running);
    fixture.componentInstance['refresh']();
    element().querySelector<HTMLButtonElement>('.open-index button')!.click();
    fixture.detectChanges();
    expect(element().querySelector('.access-log')).not.toBeNull();

    file.mockReturnValue(of({ state: 'error' }));
    history.mockReturnValue(of({ state: 'error' }));
    scopes.next('user-b');
    fixture.detectChanges();
    expect(running.observed).toBe(false);
    expect(element().querySelector('mat-card')).toBeNull();
    expect(text()).not.toContain('Synthetic');

    // The next user has to open the index, and be logged for it, themselves.
    file.mockReturnValue(of(loaded(fileFixture())));
    fixture.componentInstance['refresh']();
    fixture.detectChanges();
    expect(element().querySelector('.access-log')).toBeNull();
    expect(openLoan).toHaveBeenCalledTimes(1);
  });

  it('closes the index of the previous user even when the new answer arrives at once', () => {
    openLoan.mockReturnValue(
      of({ creditApplicationId: 877, applicationId: 'SOL-26-00877', status: 'COMPLETE', entries: [], accessLog: [] })
    );
    show();
    element().querySelector<HTMLButtonElement>('.open-index button')!.click();
    fixture.detectChanges();
    scopes.next('user-b');
    fixture.detectChanges();
    expect(text('.header-card')).toContain('Synthetic Settled');
    expect(element().querySelector('.access-log')).toBeNull();
  });

  it('masks the name of the customer where the deployment hides client data', () => {
    const hide = environment.complianceHideClientData;
    environment.complianceHideClientData = true;
    try {
      show();
      expect(text('h1')).toBe('S******** S******');
      expect(text()).not.toContain('Synthetic Settled');
    } finally {
      environment.complianceHideClientData = hide;
    }
  });
});
