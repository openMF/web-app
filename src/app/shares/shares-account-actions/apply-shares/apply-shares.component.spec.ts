/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { SharesService } from 'app/shares/shares.service';
import { ApplySharesComponent } from './apply-shares.component';

describe('ApplySharesComponent', () => {
  const businessDate = new Date(2026, 9, 18);
  let sharesService: { executeSharesAccountCommand: jest.Mock };
  let router: { navigate: jest.Mock };
  let cdr: { markForCheck: jest.Mock };

  function createComponent(): ApplySharesComponent {
    sharesService = { executeSharesAccountCommand: jest.fn(() => of({})) };
    router = { navigate: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ChangeDetectorRef, useValue: cdr },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ shareAccountActionData: { currentMarketPrice: 10 } }),
            parent: { snapshot: { params: { shareAccountId: '3' } } }
          }
        },
        { provide: Router, useValue: router },
        { provide: SharesService, useValue: sharesService },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '18 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ApplySharesComponent());
    component.ngOnInit();
    return component;
  }

  it('should submit valid share application and navigate', () => {
    const component = createComponent();
    component.applySharesForm.patchValue({ requestedDate: businessDate, requestedShares: 5 });

    component.submit();

    expect(sharesService.executeSharesAccountCommand).toHaveBeenCalledTimes(1);
    expect(sharesService.executeSharesAccountCommand).toHaveBeenCalledWith('3', 'applyadditionalshares', {
      requestedDate: '18 October 2026',
      requestedShares: 5,
      unitPrice: 10,
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
    expect(router.navigate).toHaveBeenCalledWith(['../../'], { relativeTo: TestBed.inject(ActivatedRoute) });
  });

  it('should ignore repeated submit calls while a request is in flight', () => {
    const component = createComponent();
    component.applySharesForm.patchValue({ requestedDate: businessDate, requestedShares: 5 });
    const inFlight = new Subject<any>();
    sharesService.executeSharesAccountCommand.mockReturnValueOnce(inFlight);

    component.submit();
    component.submit();

    expect(sharesService.executeSharesAccountCommand).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    inFlight.next({});
    expect(component.isSubmitting).toBe(true);
    expect(router.navigate).toHaveBeenCalledTimes(1);

    inFlight.complete();
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it('should reset isSubmitting on error and allow retrying', () => {
    const component = createComponent();
    component.applySharesForm.patchValue({ requestedDate: businessDate, requestedShares: 5 });
    sharesService.executeSharesAccountCommand
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));

    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();

    component.submit();
    expect(sharesService.executeSharesAccountCommand).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('should not call the API when the form is invalid', () => {
    const component = createComponent();

    component.submit();

    expect(sharesService.executeSharesAccountCommand).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });
});
