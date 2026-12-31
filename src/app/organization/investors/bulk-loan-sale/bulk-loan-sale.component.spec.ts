/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheck, faTimes } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { ActiveLoan, AssetTransferState } from 'app/loans/models/external-asset-owner.model';
import { ExternalAssetOwnerService } from 'app/loans/services/external-asset-owner.service';
import { SearchService } from 'app/search/search.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../../environments/environment';
import { BulkLoanSaleComponent } from './bulk-loan-sale.component';

const loan = (id: number): ActiveLoan => ({
  id,
  accountNo: `00000000${id}`,
  clientName: `Client ${id}`,
  loanProductName: 'Small Business Loan',
  currency: { code: 'USD', decimalPlaces: 2 },
  summary: { principalOutstanding: 100 * id }
});

const sellable: AssetTransferState = {
  transfers: [],
  delayedSettlement: false,
  current: null,
  commands: ['sale'],
  waitingWithoutCancel: false
};
const pendingSale: AssetTransferState = {
  ...sellable,
  current: { transferId: 9, status: 'PENDING', effectiveTo: '9999-12-31', owner: { externalId: 'OTHER' } },
  commands: ['cancel']
};
const intermediary: AssetTransferState = { ...sellable, delayedSettlement: true, commands: ['intermediarySale'] };
const refusal = (message: string) =>
  new HttpErrorResponse({ status: 403, error: { errors: [{ defaultUserMessage: message }] } });

describe('BulkLoanSaleComponent', () => {
  let service: {
    retrieveActiveLoans: jest.Mock;
    retrieveTransferState: jest.Mock;
    retrievePendingSale: jest.Mock;
    sale: jest.Mock;
  };
  let states: Record<string, AssetTransferState>;
  let permissions: string[];
  let fixture: ComponentFixture<BulkLoanSaleComponent>;
  let page: HTMLElement;
  const rbac = environment.productionModeEnableRBAC;

  const component = () => fixture.componentInstance;
  const outcomes = () =>
    component()
      .results()
      .map((result) => result.outcome);
  const soldIds = () => service.sale.mock.calls.map(([id]) => id);

  function create() {
    fixture = TestBed.createComponent(BulkLoanSaleComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
  }

  /** Fills in the terms, selects every loan that can be sold and opens the review. */
  function openReview() {
    component().saleForm.setValue({
      ownerExternalId: ' INVESTOR-1 ',
      purchasePriceRatio: 0.95,
      settlementDate: new Date(2027, 0, 15)
    });
    component().togglePage();
    component().review();
    fixture.detectChanges();
  }

  const clickSell = () => page.querySelector<HTMLButtonElement>('.sale-submit').click();
  const clickRetry = () => page.querySelector<HTMLButtonElement>('.sale-retry').click();

  beforeEach(() => {
    states = {};
    permissions = ['SALE_LOAN'];
    environment.productionModeEnableRBAC = true;
    service = {
      retrieveActiveLoans: jest.fn(() =>
        of({
          totalFilteredRecords: 3,
          pageItems: [
            loan(1),
            loan(2),
            loan(3)
          ]
        })
      ),
      retrieveTransferState: jest.fn((id: string) => of(states[id] ?? sellable)),
      retrievePendingSale: jest.fn(() => of(null)),
      sale: jest.fn((id: string) => of({ resourceId: 50 + Number(id), resourceExternalId: `transfer-${id}` }))
    };
    TestBed.configureTestingModule({
      imports: [
        BulkLoanSaleComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: ExternalAssetOwnerService,
          useValue: { ...service, executeExternalAssetOwnerLoanCommand: service.sale }
        },
        { provide: SearchService, useValue: { getSearchResults: jest.fn(() => of([])) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: Dates,
          useValue: {
            formatDate: () => '15 January 2027',
            angularToMomentFormat: () => 'DD MMMM YYYY',
            getMomentLocale: () => 'en'
          }
        },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            decimals: 2,
            businessDate: new Date(2026, 11, 30),
            maxAllowedDate: new Date(2100, 0, 1)
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faCheck, faTimes);
  });

  afterEach(() => (environment.productionModeEnableRBAC = rbac));

  it('selects only loans without a transfer that are sold straight to an investor', () => {
    states = { '2': pendingSale, '3': intermediary };
    create();

    component().togglePage();
    fixture.detectChanges();

    expect(
      component()
        .selection()
        .map(({ id }) => id)
    ).toEqual([1]);
    const boxes = Array.from(page.querySelectorAll<HTMLInputElement>('tbody input[type=checkbox]'));
    expect(boxes.map((box) => box.disabled)).toEqual([
      false,
      true,
      true
    ]);
    expect(page.querySelectorAll('tbody tr')[1].textContent).toContain('OTHER');
    expect(page.querySelectorAll('tbody tr')[2].textContent).toContain('assetOwner.bulkSale.reasons.intermediary');
  });

  it('keeps the selection when another page is opened', () => {
    create();
    component().toggleLoan(loan(1));
    service.retrieveActiveLoans.mockReturnValue(of({ totalFilteredRecords: 11, pageItems: [loan(4)] }));

    component().changePage({ pageIndex: 1, pageSize: 10, length: 11 });
    component().toggleLoan(loan(4));

    expect(service.retrieveActiveLoans).toHaveBeenLastCalledWith({ offset: 10, limit: 10 });
    expect(
      component()
        .selection()
        .map(({ id }) => id)
    ).toEqual([
      1,
      4
    ]);
  });

  it('shows the latest amount of a selected loan after its page is loaded again', () => {
    create();
    component().toggleLoan(loan(1));
    const paidDown = { ...loan(1), summary: { principalOutstanding: 50 } };
    service.retrieveActiveLoans.mockReturnValue(
      of({ totalFilteredRecords: 2, pageItems: [
          loan(2),
          paidDown
        ] })
    );

    component().changePage({ pageIndex: 0, pageSize: 25, length: 2 });

    expect(component().selection()).toEqual([paidDown]);
    expect(component().totals()[0].amount).toBe(50);
  });

  it('ignores a repeated check that answers after the page was loaded again', () => {
    create();
    const late = new Subject<AssetTransferState>();
    service.retrieveTransferState.mockReturnValueOnce(late);
    component().checkAgain(loan(1));
    states = { '1': pendingSale };
    component().loadLoans();

    late.next(sellable);
    expect(component().checkOf(loan(1)).status).toBe('blocked');

    states = {};
    component().checkAgain(loan(1));
    expect(component().checkOf(loan(1)).status).toBe('sellable');
  });

  it('shows only the loans of the client picked in the search box, until it is cleared', () => {
    create();
    const hit = { entityId: 7, entityAccountNo: '000000007', entityName: 'Client 7', entityType: 'CLIENT' };

    component().searchControl.setValue(hit);
    component().pickSearchHit(hit);
    expect(service.retrieveActiveLoans).toHaveBeenLastCalledWith({ clientId: 7, offset: 0, limit: 10 });

    component().searchControl.setValue('');
    expect(service.retrieveActiveLoans).toHaveBeenLastCalledWith({ offset: 0, limit: 10 });
  });

  it('needs valid terms and a loan before the review', () => {
    create();
    component().togglePage();
    component().review();
    expect(component().step()).toBe('select');

    component().saleForm.patchValue({ ownerExternalId: '   ', purchasePriceRatio: 1 });
    component().review();
    expect(component().step()).toBe('select');

    component().saleForm.patchValue({ ownerExternalId: 'INVESTOR-1' });
    component().clearSelection();
    component().review();
    expect(component().step()).toBe('select');
  });

  it('sells each loan once on the same terms, without a transfer external id', () => {
    create();
    openReview();
    expect(page.querySelector('.sale-figures').textContent).toContain('600.00 USD');

    clickSell();
    fixture.detectChanges();

    expect(soldIds()).toEqual([
      '1',
      '2',
      '3'
    ]);
    expect(service.sale).toHaveBeenCalledWith(
      '1',
      {
        ownerExternalId: 'INVESTOR-1',
        purchasePriceRatio: 0.95,
        settlementDate: '15 January 2027',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      },
      'sale',
      true
    );
    expect(outcomes()).toEqual([
      'sold',
      'sold',
      'sold'
    ]);
    expect(page.textContent).toContain('transfer-3');
    expect(page.querySelector('.sale-retry')).toBeNull();
  });

  it('sends the loans one after the other, and only once on a double click', () => {
    const answers: Subject<object>[] = [];
    service.sale.mockImplementation(() => {
      answers.push(new Subject());
      return answers[answers.length - 1];
    });
    create();
    openReview();
    const button = page.querySelector<HTMLButtonElement>('.sale-submit');

    button.click();
    button.click();
    component().submit();

    expect(soldIds()).toEqual(['1']);
    expect(component().isCommandRunning()).toBe(true);
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    [
      0,
      1,
      2
    ].forEach((index) => {
      answers[index].next({ resourceId: 1 });
      answers[index].complete();
    });

    expect(soldIds()).toEqual([
      '1',
      '2',
      '3'
    ]);
    expect(component().isCommandRunning()).toBe(false);
  });

  it('shows why a loan failed and tries only that loan again', () => {
    create();
    openReview();
    service.sale.mockImplementation((id: string) =>
      id === '2' ? throwError(() => refusal('Loan status is not valid for transfer.')) : of({ resourceId: 1 })
    );

    clickSell();
    fixture.detectChanges();

    expect(outcomes()).toEqual([
      'sold',
      'failed',
      'sold'
    ]);
    expect(page.querySelectorAll('tbody tr')[1].textContent).toContain('Loan status is not valid for transfer.');

    service.sale.mockClear().mockReturnValue(of({ resourceId: 2 }));
    const retry = page.querySelector<HTMLButtonElement>('.sale-retry');
    retry.click();
    retry.click();

    expect(soldIds()).toEqual(['2']);
    expect(outcomes()).toEqual([
      'sold',
      'sold',
      'sold'
    ]);
  });

  it('does not send a loan that got a transfer after it was selected', () => {
    create();
    openReview();
    states = { '1': pendingSale };

    clickSell();

    expect(soldIds()).toEqual([
      '2',
      '3'
    ]);
    expect(outcomes()[0]).toBe('blocked');
  });

  it('does not sell a loan twice when the answer of its first sale was lost', () => {
    create();
    openReview();
    service.sale.mockImplementation((id: string) =>
      id === '3' ? throwError(() => new HttpErrorResponse({ status: 504 })) : of({ resourceId: 1 })
    );
    clickSell();
    fixture.detectChanges();
    expect(outcomes()[2]).toBe('unknown');

    service.sale.mockClear();
    states = { '3': pendingSale };
    clickRetry();

    expect(service.sale).not.toHaveBeenCalled();
    expect(outcomes()[2]).toBe('blocked');
  });

  describe('when the answer of a sale was lost', () => {
    const badges = () =>
      Array.from(page.querySelectorAll('.sale-summary .sale-badge')).map((b) => b.textContent.trim());

    /** Sells three loans, of which the third gets no answer. */
    function loseAnswer() {
      create();
      openReview();
      service.sale.mockImplementation((id: string) =>
        id === '3' ? throwError(() => new HttpErrorResponse({ status: 504 })) : of({ resourceId: 1 })
      );
      clickSell();
      fixture.detectChanges();
      service.sale.mockReset().mockReturnValue(of({ resourceId: 2 }));
    }

    it('does not count the loan as not sold', () => {
      loseAnswer();

      expect(badges()).toEqual([
        'assetOwner.bulkSale.summary.sold',
        'assetOwner.bulkSale.summary.unknown'
      ]);
      expect(component().notSoldCount()).toBe(0);
    });

    it('shows a sale that waits for approval instead of sending a second one', () => {
      permissions.push('SALE_LOAN_CHECKER');
      loseAnswer();
      service.retrievePendingSale.mockReturnValue(of(77));

      clickRetry();
      fixture.detectChanges();

      expect(service.retrievePendingSale).toHaveBeenCalledWith('3');
      expect(service.sale).not.toHaveBeenCalled();
      expect(component().results()[2]).toMatchObject({ outcome: 'approval', commandId: 77 });
      expect(page.querySelector('.sale-retry')).toBeNull();
    });

    it('shows the loan as sold when its first sale did arrive', () => {
      loseAnswer();
      const current = { ...pendingSale.current, transferExternalId: 'transfer-3', owner: { externalId: 'INVESTOR-1' } };
      states = { '3': { ...pendingSale, current } };

      clickRetry();

      expect(service.sale).not.toHaveBeenCalled();
      expect(component().results()[2]).toMatchObject({ outcome: 'sold', transferExternalId: 'transfer-3' });
    });

    it('sends the sale again when no request waits for approval', () => {
      permissions.push('SALE_LOAN_CHECKER');
      loseAnswer();

      clickRetry();

      expect(soldIds()).toEqual(['3']);
      expect(outcomes()[2]).toBe('sold');
    });

    it('does not send the sale again when the user can not see requests that wait for approval', () => {
      loseAnswer();

      clickRetry();
      fixture.detectChanges();

      expect(service.retrievePendingSale).not.toHaveBeenCalled();
      expect(service.sale).not.toHaveBeenCalled();
      expect(outcomes()[2]).toBe('unknown');
      expect(page.querySelectorAll('tbody tr')[2].textContent).toContain('assetOwner.bulkSale.reasons.approvalHidden');
    });

    it('still looks for a request that waits for approval after a retry whose checks failed', () => {
      permissions.push('SALE_LOAN_CHECKER');
      loseAnswer();
      service.retrievePendingSale.mockReturnValueOnce(throwError(() => refusal('No')));
      clickRetry();
      fixture.detectChanges();
      expect(outcomes()[2]).toBe('unknown');

      service.retrieveTransferState.mockReturnValueOnce(throwError(() => refusal('No')));
      clickRetry();
      fixture.detectChanges();
      expect(outcomes()[2]).toBe('unknown');
      expect(component().notSoldCount()).toBe(0);

      service.retrievePendingSale.mockReturnValue(of(77));
      clickRetry();

      expect(service.sale).not.toHaveBeenCalled();
      expect(outcomes()[2]).toBe('approval');
    });
  });

  it('keeps showing the submitted loans when a late check takes one out of the selection', () => {
    create();
    openReview();
    const late = new Subject<AssetTransferState>();
    service.retrieveTransferState.mockReturnValueOnce(late);
    component().checkAgain(loan(1));
    clickSell();

    late.next(pendingSale);
    fixture.detectChanges();

    expect(component().selection()).toHaveLength(2);
    expect(component().termsLoans()).toHaveLength(3);
    expect(page.querySelector('.sale-figures').textContent).toContain('600.00 USD');
  });

  it('does not send a loan that can not be checked', () => {
    create();
    openReview();
    service.retrieveTransferState.mockImplementation((id: string) =>
      id === '1' ? throwError(() => refusal('No')) : of(sellable)
    );

    clickSell();

    expect(soldIds()).toEqual([
      '2',
      '3'
    ]);
    expect(component().results()[0]).toMatchObject({ outcome: 'blocked', check: { block: 'unknown' } });
  });

  it('shows a sale that waits for approval on its own and never sends it again', () => {
    create();
    openReview();
    service.sale.mockImplementation((id: string) =>
      id === '1'
        ? of({ commandId: 77, rollbackTransaction: true })
        : throwError(() => refusal('Settlement date cannot be in the past'))
    );

    clickSell();
    fixture.detectChanges();

    expect(component().approvalCount()).toBe(1);
    expect(page.querySelectorAll('tbody tr')[0].textContent).toContain('#77');

    service.sale.mockClear();
    clickRetry();
    expect(soldIds()).toEqual([
      '2',
      '3'
    ]);
  });

  it('offers the sale only with the permission to sell loans', () => {
    permissions = ['INTERMEDIARYSALE_LOAN'];
    create();
    openReview();

    expect(page.querySelector('.sale-submit')).toBeNull();
  });

  it('offers to load the loans again when they can not be read', () => {
    service.retrieveActiveLoans.mockReturnValueOnce(throwError(() => refusal('No')));
    create();
    expect(component().loans().status).toBe('failed');

    page.querySelector<HTMLButtonElement>('.sale-message button').click();

    expect(component().loans().items).toHaveLength(3);
  });
});
