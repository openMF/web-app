/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faTrash, faUndo } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { PostDatedCheckDialogComponent } from 'app/loans/custom-dialog/post-dated-check-dialog/post-dated-check-dialog.component';
import { PostDatedCheck } from 'app/loans/models/post-dated-check.model';
import { PostDatedChecksTabComponent } from './post-dated-checks-tab.component';

describe('PostDatedChecksTabComponent', () => {
  const LOAN_ID = '4';
  const currency = { code: 'USD', displaySymbol: '$' };

  function check(id: number, installmentId: number, checkNo: number): PostDatedCheck {
    return {
      id,
      installmentId,
      name: 'First National Bank',
      accountNo: 4455667788,
      checkNo,
      amount: 535.58,
      installmentDate: [
        2027,
        installmentId,
        22
      ]
    };
  }

  let loansServiceStub: {
    getPostDatedChecks: jest.Mock;
    updatePostDatedCheck: jest.Mock;
    bouncePostDatedCheck: jest.Mock;
    deletePostDatedCheck: jest.Mock;
  };
  let dialogStub: { open: jest.Mock };
  let pendingApprovalStub: { handle: jest.Mock };
  let cdrStub: { markForCheck: jest.Mock };

  function createComponent(
    resolvedChecks: PostDatedCheck[] | null,
    loanDetailsData: any = { currency },
    routeData: any = of({ loanPostDatedChecks: resolvedChecks }),
    parentParams: any = { snapshot: { paramMap: convertToParamMap({ loanId: LOAN_ID }) } },
    productType = 'loan'
  ): PostDatedChecksTabComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          // The tab is a child route: `loanId` and the loan details live on the parent.
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({ productType }) },
            data: routeData,
            parent: {
              ...parentParams,
              data: of({ loanDetailsData })
            }
          }
        },
        { provide: LoansService, useValue: loansServiceStub },
        { provide: MatDialog, useValue: dialogStub },
        { provide: PendingApprovalService, useValue: pendingApprovalStub },
        { provide: ChangeDetectorRef, useValue: cdrStub },
        { provide: SettingsService, useValue: { language: { code: 'en' } } },
        { provide: TranslateService, useValue: { instant: jest.fn((key: string) => key.split('.').pop()) } }
      ]
    });
    return TestBed.runInInjectionContext(() => new PostDatedChecksTabComponent());
  }

  function dialogReturns(result: unknown): void {
    dialogStub.open.mockReturnValue({ afterClosed: () => of(result) });
  }

  beforeEach(() => {
    loansServiceStub = {
      getPostDatedChecks: jest.fn(() => of([check(6, 2, 100202)])),
      updatePostDatedCheck: jest.fn(() => of({ resourceId: 6 })),
      bouncePostDatedCheck: jest.fn(() => of({ resourceId: 4 })),
      deletePostDatedCheck: jest.fn(() => of({ resourceId: 5 }))
    };
    dialogStub = { open: jest.fn() };
    dialogReturns(undefined);
    pendingApprovalStub = { handle: jest.fn(() => false) };
    cdrStub = { markForCheck: jest.fn() };
  });

  it('lists the resolved checks in installment order', () => {
    const component = createComponent([
      check(5, 3, 100203),
      check(4, 1, 100201)
    ]);

    expect(component.loanId).toBe(LOAN_ID);
    expect(component.checks.map((c) => c.installmentId)).toEqual([
      1,
      3
    ]);
  });

  it('reports a failed read instead of an empty list', () => {
    const component = createComponent(null);

    expect(component.loadFailed).toBe(true);
    expect(component.checks).toEqual([]);
  });

  it('reads the checks again on retry and clears the error', () => {
    const component = createComponent(null);

    component.retry();

    expect(loansServiceStub.getPostDatedChecks).toHaveBeenCalledWith(LOAN_ID);
    expect(component.loadFailed).toBe(false);
    expect(component.checks.map((c) => c.id)).toEqual([6]);
    expect(cdrStub.markForCheck).toHaveBeenCalled();
  });

  it('shows the error state when a refresh fails, without keeping the old rows', () => {
    const component = createComponent([check(4, 1, 100201)]);
    loansServiceStub.getPostDatedChecks.mockReturnValue(throwError(() => new Error('500')));

    component.retry();

    expect(component.loadFailed).toBe(true);
    expect(component.checks).toEqual([]);
  });

  it('keeps only the newest refresh', () => {
    const component = createComponent([check(4, 1, 100201)]);
    const first = new Subject<PostDatedCheck[]>();
    const second = new Subject<PostDatedCheck[]>();
    loansServiceStub.getPostDatedChecks.mockReturnValueOnce(first).mockReturnValueOnce(second);

    component.retry();
    component.retry();
    second.next([check(7, 1, 100301)]);
    first.next([check(4, 1, 100201)]);

    expect(component.checks.map((c) => c.id)).toEqual([7]);
  });

  it('sends commands to the loan of the latest resolved list when the tab is reused', () => {
    const paramMap = { loanId: LOAN_ID };
    const routeData = new Subject<any>();
    const component = createComponent(null, { currency }, routeData, {
      snapshot: {
        get paramMap() {
          return convertToParamMap(paramMap);
        }
      }
    });
    paramMap.loanId = '9';
    routeData.next({ loanPostDatedChecks: [check(8, 1, 500)] });
    dialogReturns({ delete: true });

    component.deleteCheck(component.checks[0]);

    expect(component.loanId).toBe('9');
    expect(loansServiceStub.deletePostDatedCheck).toHaveBeenCalledWith('9', 8);
  });

  it('offers no actions on a check whose installment is paid off', () => {
    const component = createComponent(
      [
        check(4, 1, 100201),
        check(6, 2, 100202)
      ],
      {
        currency,
        repaymentSchedule: {
          periods: [
            { period: 1, complete: true },
            { period: 2, complete: false }
          ]
        }
      }
    );

    expect(component.isOpen(component.checks[0])).toBe(false);
    expect(component.isOpen(component.checks[1])).toBe(true);
    expect(component.isOpen({ ...component.checks[1], status: 2 })).toBe(false);
  });

  it('opens the edit dialog with the check and the loan currency', () => {
    const component = createComponent([check(4, 1, 100201)]);

    component.editCheck(component.checks[0]);

    expect(dialogStub.open).toHaveBeenCalledWith(PostDatedCheckDialogComponent, {
      data: { mode: 'edit', check: component.checks[0], currency },
      width: '28rem'
    });
    expect(loansServiceStub.updatePostDatedCheck).not.toHaveBeenCalled();
  });

  it('sends the edit with the locale and re-reads the checks', () => {
    const component = createComponent([check(6, 2, 100202)]);
    dialogReturns({ name: 'Main Branch', accountNo: 1, amount: 540 });

    component.editCheck(component.checks[0]);

    expect(loansServiceStub.updatePostDatedCheck).toHaveBeenCalledWith(LOAN_ID, 6, {
      name: 'Main Branch',
      accountNo: 1,
      amount: 540,
      locale: 'en'
    });
    expect(pendingApprovalStub.handle).toHaveBeenCalledWith({ resourceId: 6 });
    expect(loansServiceStub.getPostDatedChecks).toHaveBeenCalledWith(LOAN_ID);
    expect(cdrStub.markForCheck).toHaveBeenCalled();
  });

  it('bounces a check with its replacement', () => {
    const component = createComponent([check(4, 1, 100201)]);
    const replacement = { installmentId: 1, checkNo: 100301, name: 'City Savings Bank', accountNo: 99, amount: 535.58 };
    dialogReturns(replacement);

    component.bounceCheck(component.checks[0]);

    expect(dialogStub.open.mock.calls[0][1].data.mode).toBe('bounce');
    expect(loansServiceStub.bouncePostDatedCheck).toHaveBeenCalledWith(LOAN_ID, 4, { ...replacement, locale: 'en' });
    expect(loansServiceStub.getPostDatedChecks).toHaveBeenCalled();
  });

  it('reports a command held for a checker', () => {
    const component = createComponent([check(4, 1, 100201)]);
    const queued = { commandId: 12, rollbackTransaction: true };
    loansServiceStub.bouncePostDatedCheck.mockReturnValue(of(queued));
    dialogReturns({ installmentId: 1, checkNo: 2, name: 'B', accountNo: 3, amount: 4 });

    component.bounceCheck(component.checks[0]);

    expect(pendingApprovalStub.handle).toHaveBeenCalledWith(queued);
  });

  it('deletes a check after confirmation', () => {
    const component = createComponent([check(5, 3, 100203)]);
    dialogReturns({ delete: true });

    component.deleteCheck(component.checks[0]);

    expect(dialogStub.open).toHaveBeenCalledWith(DeleteDialogComponent, {
      data: { deleteContext: 'Check Number: 100203' }
    });
    expect(loansServiceStub.deletePostDatedCheck).toHaveBeenCalledWith(LOAN_ID, 5);
    expect(component.checks.map((c) => c.id)).toEqual([6]);
  });

  it('keeps the check when the delete is cancelled', () => {
    const component = createComponent([check(5, 3, 100203)]);

    component.deleteCheck(component.checks[0]);

    expect(loansServiceStub.deletePostDatedCheck).not.toHaveBeenCalled();
    expect(loansServiceStub.getPostDatedChecks).not.toHaveBeenCalled();
  });

  it('reads the loan on screen on retry, also when the route data did not change', () => {
    const paramMap = { loanId: LOAN_ID };
    const component = createComponent(null, { currency }, of({ loanPostDatedChecks: null }), {
      snapshot: {
        get paramMap() {
          return convertToParamMap(paramMap);
        }
      }
    });
    paramMap.loanId = '9';

    component.retry();

    expect(loansServiceStub.getPostDatedChecks).toHaveBeenCalledWith('9');
  });

  it('re-reads the checks when a command fails, since it may have been applied', () => {
    const component = createComponent([check(5, 3, 100203)]);
    loansServiceStub.deletePostDatedCheck.mockReturnValue(throwError(() => new Error('timeout')));
    dialogReturns({ delete: true });

    component.deleteCheck(component.checks[0]);

    expect(pendingApprovalStub.handle).not.toHaveBeenCalled();
    expect(loansServiceStub.getPostDatedChecks).toHaveBeenCalledWith(LOAN_ID);
  });

  it('does not delete when another loan was opened while the dialog was open', () => {
    const paramMap = { loanId: LOAN_ID };
    const closed = new Subject<{ delete: boolean }>();
    const component = createComponent([check(5, 3, 100203)], { currency }, undefined, {
      snapshot: {
        get paramMap() {
          return convertToParamMap(paramMap);
        }
      }
    });
    dialogStub.open.mockReturnValue({ afterClosed: () => closed });

    component.deleteCheck(component.checks[0]);
    paramMap.loanId = '9';
    closed.next({ delete: true });

    expect(loansServiceStub.deletePostDatedCheck).not.toHaveBeenCalled();
  });

  it('drops a read that started before the latest visit of the same loan', () => {
    const routeData = new Subject<any>();
    const late = new Subject<PostDatedCheck[]>();
    const component = createComponent(null, { currency }, routeData);
    routeData.next({ loanPostDatedChecks: [check(4, 1, 100201)] });
    loansServiceStub.getPostDatedChecks.mockReturnValueOnce(late);

    component.retry();
    routeData.next({ loanPostDatedChecks: [check(7, 1, 100301)] });
    late.next([check(4, 1, 100201)]);

    expect(component.checks.map((c) => c.id)).toEqual([7]);
  });

  it('drops a loan read that ends after the tab moved to a Working Capital loan', () => {
    const late = new Subject<PostDatedCheck[]>();
    const component = createComponent([check(4, 1, 100201)]);
    loansServiceStub.getPostDatedChecks.mockReturnValueOnce(late);

    component.retry();
    Object.assign(TestBed.inject(ActivatedRoute).snapshot, {
      queryParamMap: convertToParamMap({ productType: 'working-capital' })
    });
    late.next([check(9, 1, 999)]);

    expect(component.supported).toBe(false);
    expect(component.checks.map((c) => c.id)).toEqual([4]);
  });

  it('reads and changes nothing for a Working Capital loan', () => {
    const component = createComponent([], { currency }, undefined, undefined, 'working-capital');

    component.retry();

    expect(component.supported).toBe(false);
    expect(loansServiceStub.getPostDatedChecks).not.toHaveBeenCalled();
  });

  describe('rendered', () => {
    const buttons = (fixture: { nativeElement: HTMLElement }) =>
      Array.from(fixture.nativeElement.querySelectorAll('tr.mat-mdc-row')).map(
        (row) => (row as HTMLElement).querySelectorAll('button').length
      );

    it('shows the actions only for checks whose installment is not paid off, and follows the schedule', () => {
      const parentData = new BehaviorSubject<any>({
        loanDetailsData: { currency, repaymentSchedule: { periods: [{ period: 1, complete: true }] } }
      });
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [
          PostDatedChecksTabComponent,
          NoopAnimationsModule,
          TranslateModule.forRoot()
        ],
        providers: [
          DatePipe,
          DecimalPipe,
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: { paramMap: convertToParamMap({}), queryParamMap: convertToParamMap({}) },
              data: of({
                loanPostDatedChecks: [
                  check(4, 1, 100201),
                  check(6, 2, 100202)
                ]
              }),
              parent: { snapshot: { paramMap: convertToParamMap({ loanId: LOAN_ID }) }, data: parentData }
            }
          },
          { provide: LoansService, useValue: loansServiceStub },
          { provide: MatDialog, useValue: dialogStub },
          { provide: PendingApprovalService, useValue: pendingApprovalStub },
          { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
          {
            provide: SettingsService,
            useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', decimals: 2 }
          }
        ]
      });
      TestBed.inject(FaIconLibrary).addIcons(faEdit, faUndo, faTrash);
      const fixture = TestBed.createComponent(PostDatedChecksTabComponent);
      fixture.detectChanges();

      expect(buttons(fixture)).toEqual([
        0,
        3
      ]);

      parentData.next({ loanDetailsData: { currency, repaymentSchedule: { periods: [] } } });
      fixture.detectChanges();

      expect(buttons(fixture)).toEqual([
        3,
        3
      ]);
    });
  });
});
