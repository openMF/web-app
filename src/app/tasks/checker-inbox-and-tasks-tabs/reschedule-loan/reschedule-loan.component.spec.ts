/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheck, faTimes } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { TasksService } from '../../tasks.service';
import { RescheduleLoanComponent } from './reschedule-loan.component';

describe('RescheduleLoanComponent', () => {
  let batch: Subject<any[]>;
  const submitBatchData = jest.fn((_requests: any[]) => (batch = new Subject()));
  const alert = jest.fn();
  let fixture: ComponentFixture<RescheduleLoanComponent>;
  let component: RescheduleLoanComponent;
  let navigateByUrl: jest.SpyInstance;

  beforeEach(async () => {
    jest.clearAllMocks();
    const request = (id: number, clientName: string) => ({
      id,
      clientName,
      rescheduleReasonCodeValue: { name: 'Flood' }
    });
    await TestBed.configureTestingModule({
      imports: [
        RescheduleLoanComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              rescheduleLoansData: [
                request(1, 'Asha'),
                request(2, 'Juma')
              ]
            })
          }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ confirm: true }) }) } },
        { provide: AlertService, useValue: { alert } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 9, 15), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: TasksService, useValue: { submitBatchData } },
        DatePipe
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faCheck, faTimes);
    navigateByUrl = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(RescheduleLoanComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const button = (name: string): HTMLButtonElement =>
    [...fixture.nativeElement.querySelectorAll('button')].find((element) => element.textContent.includes(name));

  const tick = (row: number) => {
    fixture.nativeElement.querySelectorAll('td mat-checkbox input')[row].click();
    fixture.detectChanges();
  };

  const approvedUrls = () => {
    component.bulkLoanRescheduleRequest('approve');
    return submitBatchData.mock.calls[0][0].map((request) => request.relativeUrl);
  };

  it('approves only the requests that match the filter', () => {
    component.applyFilter('Asha');
    component.masterToggle();

    expect(approvedUrls()).toEqual(['rescheduleloans/1?command=approve']);
  });

  it('drops a selected request once the filter hides it', () => {
    component.masterToggle();
    component.applyFilter('Juma');

    expect(approvedUrls()).toEqual(['rescheduleloans/2?command=approve']);
  });

  it('keeps Approve and Reject off while a batch is running, so a request cannot be sent twice', () => {
    expect(button('Approve').disabled).toBe(true);
    tick(0);
    expect(button('Approve').disabled).toBe(false);

    component.bulkLoanReschedule('Approve');
    fixture.detectChanges();

    expect(button('Approve').disabled).toBe(true);
    expect(button('Reject').disabled).toBe(true);
    expect(navigateByUrl).not.toHaveBeenCalled();

    batch.error(new Error('timeout'));
    fixture.detectChanges();
    expect(button('Approve').disabled).toBe(false); // A failed batch turns them on again, without leaving the page.
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('shows and reloads nothing once the page is left before the batch answers', () => {
    component.masterToggle();
    component.bulkLoanRescheduleRequest('approve');
    fixture.destroy();
    expect(batch.observed).toBe(true); // The request itself is not cancelled.

    batch.next([{ requestId: 2, statusCode: 403, body: '{"errors":[{"defaultUserMessage":"The loan is closed."}]}' }]);
    batch.complete();

    expect(alert).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('still loads the page again when a refusal can not be read', () => {
    component.masterToggle();
    component.bulkLoanRescheduleRequest('approve');

    batch.next([{ requestId: 1, statusCode: 502, body: 'Bad Gateway' }]);
    batch.complete();

    expect(alert).toHaveBeenCalledWith(
      expect.objectContaining({ message: '#1: errors.error.server.internal.message' })
    );
    expect(navigateByUrl).toHaveBeenCalledTimes(1);
  });

  it('does not put a request number on a refusal that matches none of the sent requests', () => {
    component.masterToggle();
    component.bulkLoanRescheduleRequest('approve');

    batch.next([{ requestId: 9, statusCode: 403, body: '{"errors":[{"defaultUserMessage":"The loan is closed."}]}' }]);
    batch.complete();

    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ message: 'The loan is closed.' }));
  });

  it('names the requests that Fineract refused', () => {
    component.masterToggle();
    component.bulkLoanRescheduleRequest('approve');

    batch.next([
      { requestId: 1, statusCode: 200, body: '{"resourceId":1}' },
      { requestId: 2, statusCode: 403, body: '{"errors":[{"defaultUserMessage":"The loan is closed."}]}' }
    ]);
    batch.complete();

    expect(alert).toHaveBeenCalledWith(expect.objectContaining({ message: '#2: The loan is closed.' }));
    expect(navigateByUrl).toHaveBeenCalledTimes(1);
  });
});
