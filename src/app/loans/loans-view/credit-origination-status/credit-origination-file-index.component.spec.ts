/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormGroup } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { describe, expect, it, jest } from '@jest/globals';
import { Observable, Subject, of, throwError } from 'rxjs';

import { SettingsService } from 'app/settings/settings.service';
import { normalizeCreditOriginationBoard } from '../../models/credit-origination-board.model';
import { LoansService } from '../../loans.service';
import { CreditOriginationFileIndexComponent } from './credit-origination-file-index.component';

describe('CreditOriginationFileIndexComponent', () => {
  let fixture: ComponentFixture<CreditOriginationFileIndexComponent>;
  let loan: jest.Mock<(id: number) => Observable<unknown>>;
  let prospect: jest.Mock<(id: string) => Observable<unknown>>;
  const text = () => fixture.nativeElement.textContent as string;
  const toggle = () => {
    fixture.nativeElement.querySelector('button').click();
    fixture.detectChanges();
  };

  const summary = { status: 'MISSING_ITEMS', indexedCount: 1, requiredCount: 2, missingCount: 1 };
  const index = {
    ...summary,
    creditApplicationId: 87,
    entries: [
      {
        document: 'IDENTIFICATION',
        stage: 'ONBOARDING',
        system: 'DIDIT',
        externalId: 'did_synthetic',
        custodian: 'Compliance',
        status: 'INDEXED'
      },
      { document: 'NATIVE_LOAN', system: 'MIFOS_X', externalId: '000000087', custodian: 'MIFOS_X', status: 'INDEXED' },
      { document: 'FUTURE_DOCUMENT', status: 'MISSING' }
    ],
    accessLog: [{ accessedAt: '2026-12-08T16:18:00Z', user: 'synthetic.auditor', role: 'Auditor' }]
  };
  const board = (fields: Record<string, unknown> = {}) =>
    normalizeCreditOriginationBoard({
      creditApplicationId: 87,
      clientId: 90,
      stages: [],
      fileIndexSummary: summary,
      ...fields
    });

  function show(response: Observable<unknown> = of(index), fields: Record<string, unknown> = {}): void {
    loan = jest.fn(() => response);
    prospect = jest.fn(() => response);
    TestBed.configureTestingModule({
      imports: [
        CreditOriginationFileIndexComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        {
          provide: LoansService,
          useValue: { getCreditOriginationFileIndex: loan, getCreditProspectFileIndex: prospect }
        },
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm', language: { code: 'en' } }
        }
      ]
    });
    fixture = TestBed.createComponent(CreditOriginationFileIndexComponent);
    fixture.componentRef.setInput('board', board(fields));
    fixture.detectChanges();
  }

  it('reads the audited index once, only when the user opens it', () => {
    show();
    expect(loan).not.toHaveBeenCalled();
    expect(text()).toContain('creditOrigination.fileIndex.audited');
    expect(text()).not.toContain('did_synthetic');

    toggle();
    expect(loan).toHaveBeenCalledWith(87);
    expect(prospect).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')).toHaveLength(3);
    expect(text()).toContain('did_synthetic');
    expect(text()).not.toContain('MIFOS_X');
    expect(text()).toContain('creditOrigination.fileIndex.unknownDocument');
    expect(text()).not.toContain('FUTURE_DOCUMENT');
    expect(fixture.nativeElement.querySelector('.access-log').textContent).toContain('synthetic.auditor');

    // A board refresh brings a new object and must not consult the file again.
    fixture.componentRef.setInput('board', board());
    fixture.detectChanges();
    expect(loan).toHaveBeenCalledTimes(1);

    toggle();
    expect(text()).not.toContain('did_synthetic');
    expect(loan).toHaveBeenCalledTimes(1);
  });

  it('opens the file of a CRM application by its Application ID', () => {
    show(of({ ...index, creditApplicationId: undefined, applicationId: 'CRM-0003' }), {
      creditApplicationId: null,
      clientId: null,
      applicationId: 'CRM-0003'
    });
    toggle();

    expect(prospect).toHaveBeenCalledWith('CRM-0003');
    expect(loan).not.toHaveBeenCalled();
    expect(text()).toContain('did_synthetic');
  });

  it.each([
    [
      'another application',
      of({ ...index, creditApplicationId: 88 }),
      'creditOrigination.fileIndex.error'
    ],
    [
      'a missing permission',
      throwError(() => new HttpErrorResponse({ status: 403 })),
      'creditOrigination.fileIndex.forbidden'
    ],
    [
      'an unrecorded access',
      throwError(() => new HttpErrorResponse({ status: 500 })),
      'creditOrigination.fileIndex.error'
    ]
  ])('shows no entries for %s', (_case, response, message) => {
    show(response);
    toggle();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(message);
    expect(text()).not.toContain('did_synthetic');
  });

  it('drops the answer when the index is closed before it arrives', () => {
    const response = new Subject<unknown>();
    show(response);
    toggle();
    toggle();
    response.next(index);
    fixture.detectChanges();

    expect(response.observed).toBe(false);
    expect(text()).not.toContain('did_synthetic');
  });

  it('never calls an unverified file complete', () => {
    show(of(null), { fileIndexSummary: { status: 'UNKNOWN' } });
    expect(text()).toContain('creditOrigination.guidance.notVerified');
    expect(text()).toContain('creditOrigination.fileIndex.unknown');

    TestBed.resetTestingModule();
    show(of(null), { fileIndexSummary: undefined });
    expect(text()).toContain('creditOrigination.fileIndex.unavailable');
    expect(fixture.nativeElement.querySelector('button')).toBeNull();
  });

  describe('NOM-151 certificates and declared consultations', () => {
    const certified = {
      ...index,
      entries: [
        {
          ...index.entries[0],
          certification: { status: 'CERTIFIED', reference: 'nom-synthetic-1', certifiedOn: '2026-12-08T16:00:00Z' }
        },
        { ...index.entries[1], certification: { status: 'NOT_APPLICABLE', reason: 'SYSTEM_RECORD' } },
        { document: 'SIGNED_CONTRACT', externalId: 'mf_1', status: 'INDEXED', certification: { status: 'UNKNOWN' } },
        { document: 'TAX_CERTIFICATE', externalId: 'syn_1', status: 'INDEXED', certification: { status: 'MISSING' } },
        { document: 'PROOF_OF_ADDRESS', status: 'MISSING' }
      ],
      accessLog: [
        {
          accessedAt: '2026-12-17T17:20:00Z',
          user: 'synthetic.inspector',
          role: 'CNBV reader',
          resource: 'FILE_INDEX',
          category: 'CNBV',
          reason: 'Quarterly review',
          requestReference: 'CNBV-REQ-118'
        },
        { accessedAt: '2026-12-16T15:05:00Z', user: 'cnbv.lookalike', role: 'CNBV', resource: 'FILE_INDEX' }
      ]
    };
    const cells = () =>
      Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('td.mat-column-certification')).map((cell) =>
        cell.textContent!.replace(/\s+/g, ' ').trim()
      );
    const form = (): HTMLFormElement | null => fixture.nativeElement.querySelector('form.consultation');
    const component = () => fixture.componentInstance as unknown as { consultation: FormGroup };
    const openButton = () => fixture.nativeElement.querySelector('.open-index button') as HTMLButtonElement;

    it('shows a certificate only as the server reports it, never from an external ID', () => {
      show(of(certified));
      toggle();
      expect(cells()[0]).toContain('creditOrigination.fileIndex.certification.CERTIFIED');
      expect(cells()[0]).toContain('nom-synthetic-1');
      expect(cells().slice(1)).toEqual([
        'creditOrigination.scoring.statuses.NOT_APPLICABLE',
        'creditOrigination.guidance.notVerified',
        'creditOrigination.fileIndex.certification.MISSING',
        '—'
      ]);
    });

    it('leaves the column and the declaration out for a board or a server without them', () => {
      show();
      expect(form()).toBeNull();
      toggle();
      expect(cells()).toEqual([]);
      expect(fixture.nativeElement.querySelector('.categories')).toBeNull();
    });

    it('sends the declared purpose, and asks for the reference of a request of the CNBV', () => {
      show(of(certified));
      fixture.componentRef.setInput('declareConsultation', true);
      fixture.detectChanges();
      component().consultation.controls.consultationCategory.setValue('CNBV');
      component().consultation.controls.requestReference.setValue('  ');
      openButton().click();
      fixture.detectChanges();
      expect(loan).not.toHaveBeenCalled();
      expect(form()!.textContent).toContain('creditOrigination.fileIndex.consultation.referenceRequired');

      component().consultation.setValue({
        consultationCategory: 'CNBV',
        consultationReason: '',
        requestReference: ' CNBV-REQ-118 '
      });
      openButton().click();
      fixture.detectChanges();
      expect(loan).toHaveBeenCalledWith(87, { consultationCategory: 'CNBV', requestReference: 'CNBV-REQ-118' });
      expect(form()).toBeNull();

      // Closing and opening again is another consultation, which starts without a purpose.
      openButton().click();
      fixture.detectChanges();
      openButton().click();
      expect(loan).toHaveBeenLastCalledWith(87, {});
    });

    it('filters by the declared category, never by a role or a user name', () => {
      show(of(certified));
      toggle();
      const log = () => fixture.nativeElement.querySelector('.access-log').textContent;
      expect(log()).toContain('CNBV-REQ-118');
      expect(log()).toContain('Quarterly review');
      expect(log()).toContain('cnbv.lookalike');
      const chips: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('.categories button'));
      expect(chips).toHaveLength(4);
      expect(chips[1].textContent).toContain('CNBV · 1');

      chips[1].click();
      fixture.detectChanges();
      expect(log()).toContain('synthetic.inspector');
      expect(log()).not.toContain('cnbv.lookalike');
    });
  });

  it('keeps the declaration when no source could be consulted, because nothing was logged', () => {
    show(of({ creditApplicationId: 87, status: 'UNKNOWN', entries: null, accessLog: null }));
    fixture.componentRef.setInput('declareConsultation', true);
    fixture.detectChanges();
    const { consultation } = fixture.componentInstance as unknown as { consultation: FormGroup };
    const declared = {
      consultationCategory: 'CNBV',
      consultationReason: 'Quarterly review',
      requestReference: 'CNBV-REQ-118'
    };
    consultation.setValue(declared);
    const button = () => fixture.nativeElement.querySelector('.open-index button') as HTMLButtonElement;
    button().click();
    fixture.detectChanges();
    expect(consultation.value).toEqual(declared);
    button().click();
    fixture.detectChanges();
    button().click();
    expect(loan).toHaveBeenCalledTimes(2);
    expect(loan).toHaveBeenLastCalledWith(87, declared);
  });
});
