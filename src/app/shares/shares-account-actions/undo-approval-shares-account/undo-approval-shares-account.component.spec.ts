/**
 * Copyright since 2027 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SharesService } from 'app/shares/shares.service';
import { UndoApprovalSharesAccountComponent } from './undo-approval-shares-account.component';

describe('UndoApprovalSharesAccountComponent', () => {
  let sharesService: { executeSharesAccountCommand: jest.Mock };
  let router: { navigate: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let pendingApproval: { handle: jest.Mock };

  function createComponent(): UndoApprovalSharesAccountComponent {
    sharesService = { executeSharesAccountCommand: jest.fn(() => of({})) };
    router = { navigate: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    pendingApproval = { handle: jest.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: cdr },
        {
          provide: ActivatedRoute,
          useValue: { parent: { snapshot: { params: { shareAccountId: '42' } } } }
        },
        { provide: Router, useValue: router },
        { provide: SharesService, useValue: sharesService },
        { provide: PendingApprovalService, useValue: pendingApproval }
      ]
    });
    return TestBed.runInInjectionContext(() => new UndoApprovalSharesAccountComponent());
  }

  it('should submit undo approval and navigate', () => {
    const component = createComponent();

    component.submit();

    expect(sharesService.executeSharesAccountCommand).toHaveBeenCalledTimes(1);
    expect(sharesService.executeSharesAccountCommand).toHaveBeenCalledWith('42', 'undoapproval', {});
    expect(pendingApproval.handle).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['../../'], { relativeTo: TestBed.inject(ActivatedRoute) });
  });

  it('should ignore repeated submit calls while a request is in flight', () => {
    const component = createComponent();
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
});
