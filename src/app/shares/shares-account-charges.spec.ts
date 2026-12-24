/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe, DecimalPipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { defer, of, Subject } from 'rxjs';

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SettingsService } from 'app/settings/settings.service';
import { CreateSharesAccountComponent } from './create-shares-account/create-shares-account.component';
import { EditSharesAccountComponent } from './edit-shares-account/edit-shares-account.component';
import { SharesAccountChargesStepComponent } from './shares-account-stepper/shares-account-charges-step/shares-account-charges-step.component';
import { SharesService } from './shares.service';

/** Trimmed answers in the shape a local Fineract returns them, for client 12. */
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const usd = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, inMultiplesOf: 1, displaySymbol: '$' };
const flat = { id: 1, code: 'chargeCalculationType.flat', value: 'Flat' };
const activationFee = {
  name: 'Share Activation Fee',
  currency: usd,
  chargeTimeType: { id: 13, code: 'chargeTimeType.activation', value: 'Share Account Activate' },
  chargeCalculationType: flat
};
const purchaseFee = {
  name: 'Share Purchase Fee',
  currency: usd,
  chargeTimeType: { id: 14, code: 'chargeTimeType.sharespurchase', value: 'Share Purchase' },
  chargeCalculationType: flat
};
const redeemFee = {
  name: 'Share Redeem Fee',
  currency: usd,
  chargeTimeType: { id: 15, code: 'chargeTimeType.sharesredeem', value: 'Share Redeem' },
  chargeCalculationType: flat
};
/** Charge definitions, for the Add button. */
const chargeOptions = [
  { id: 7, amount: 10, active: true, penalty: false, ...activationFee },
  { id: 8, amount: 5, active: true, penalty: false, ...purchaseFee },
  { id: 9, amount: 3, active: true, penalty: false, ...redeemFee }
];
const productOptions = [
  { id: 1, name: 'Share Product' },
  { id: 2, name: 'Share Product Two' }
];
const savingsAccount = { id: 13, accountNo: '000000013', currency: usd };
const submittedOn = [
  2026,
  12,
  15
];

/** GET /accounts/share/template?clientId=12&productId=..., a product fee has chargeId, no id and amountOrPercentage 0. */
function productTemplate(productId: string) {
  return {
    clientId: 12,
    currency: usd,
    currentMarketPrice: 2,
    charges:
      productId === '2'
        ? [{ chargeId: 9, amount: 3, amountOrPercentage: 0, ...redeemFee }]
        : [{ chargeId: 7, amount: 10, amountOrPercentage: 0, ...activationFee }],
    lockinPeriodFrequencyTypeOptions: [{ id: 0, value: 'Days' }],
    minimumActivePeriodFrequencyTypeOptions: [{ id: 0, value: 'Days' }],
    clientSavingsAccounts: [savingsAccount]
  };
}

/**
 * GET /accounts/share/11?template=true: account charges 21, 20 and 19 are charge definitions 7, 8 and 9.
 * `amount` is what is due now, so the redeem fee shows 0 until shares are redeemed.
 */
const accountAndTemplate = {
  id: 11,
  clientId: 12,
  productId: 1,
  status: { id: 100, value: 'Submitted and pending approval' },
  timeline: { submittedOnDate: submittedOn },
  currency: usd,
  summary: { totalPendingForApprovalShares: 20 },
  purchasedShares: [
    { id: 30, purchasedDate: submittedOn, numberOfShares: 20, purchasedPrice: 2, type: { id: 500 }, amount: 45 }
  ],
  savingsAccountId: 13,
  currentMarketPrice: 2,
  allowDividendCalculationForInactiveClients: false,
  charges: [
    { id: 21, chargeId: 7, accountId: 11, amount: 10, amountOrPercentage: 10, ...activationFee },
    { id: 20, chargeId: 8, accountId: 11, amount: 5, amountOrPercentage: 5, ...purchaseFee },
    { id: 19, chargeId: 9, accountId: 11, amount: 0, amountOrPercentage: 3, ...redeemFee }
  ],
  productOptions,
  chargeOptions,
  clientSavingsAccounts: [savingsAccount]
};

describe('Share account charges sent to Fineract', () => {
  let sharesService: {
    getSharesAccountTemplate: jest.Mock;
    createSharesAccount: jest.Mock;
    updateSharesAccount: jest.Mock;
  };

  function setUp(routeData: any) {
    sharesService = {
      // The product template comes back after the page has rendered, as from the server.
      getSharesAccountTemplate: jest.fn((clientId: string, productId: string) =>
        defer(() => Promise.resolve(productTemplate(String(productId))))
      ),
      createSharesAccount: jest.fn(() => of({ resourceId: 10 })),
      updateSharesAccount: jest.fn(() => of({ resourceId: 11 }))
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        DatePipe,
        DecimalPipe,
        provideNativeDateAdapter(),
        provideNoopAnimations(),
        { provide: ActivatedRoute, useValue: { data: of(routeData) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: SharesService, useValue: sharesService },
        { provide: PendingApprovalService, useValue: { handle: jest.fn(() => false) } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 22),
            dateFormat: 'dd MMMM yyyy',
            decimals: 2,
            language: { name: 'English', code: 'en' }
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
  }

  async function render<T>(component: new (...args: any[]) => T) {
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const chargesStep: SharesAccountChargesStepComponent = fixture.debugElement.query(
      By.directive(SharesAccountChargesStepComponent)
    ).componentInstance;
    return { fixture, page: fixture.componentInstance as any, chargesStep };
  }

  async function createWithProduct() {
    setUp({ sharesAccountTemplate: { clientId: 12, clientName: 'Client', productOptions, chargeOptions } });
    const rendered = await render(CreateSharesAccountComponent);
    rendered.page.sharesAccountDetailsForm.patchValue({ productId: 1, submittedDate: new Date(2026, 11, 15) });
    rendered.fixture.detectChanges();
    await rendered.fixture.whenStable();
    rendered.fixture.detectChanges();
    return rendered;
  }

  it('sends the product fee and a charge added with the Add button on Create', async () => {
    const { fixture, page, chargesStep } = await createWithProduct();
    page.sharesAccountTermsForm.patchValue({
      requestedShares: 20,
      savingsAccountId: 13,
      applicationDate: new Date(2026, 11, 15)
    });
    chargesStep.addCharge({ value: chargeOptions[1] });
    fixture.detectChanges();

    page.submit();

    const body = JSON.parse(JSON.stringify(sharesService.createSharesAccount.mock.calls[0][0]));
    expect(body.charges).toEqual([
      { chargeId: 7, amount: 10 },
      { chargeId: 8, amount: 5 }
    ]);
  });

  it('does not offer the product fee again in the Add list on Create', async () => {
    const { fixture } = await createWithProduct();
    const addList: MatSelect = fixture.debugElement
      .query(By.directive(SharesAccountChargesStepComponent))
      .query(By.directive(MatSelect)).componentInstance;

    addList.open();
    fixture.detectChanges();

    expect(addList.options.map((option) => option.value.id)).toEqual([
      8,
      9
    ]);
  });

  it('keeps every charge of the account with its own amount on Edit when only the shares change', async () => {
    setUp({ sharesAccountAndTemplate: clone(accountAndTemplate) });
    const { fixture, page } = await render(EditSharesAccountComponent);

    page.sharesAccountTermsForm.patchValue({ requestedShares: 25 });
    page.sharesAccountTermsForm.markAsDirty();
    fixture.detectChanges();

    page.submit();

    const body = JSON.parse(JSON.stringify(sharesService.updateSharesAccount.mock.calls[0][1]));
    expect(body.requestedShares).toBe(25);
    expect(body.charges).toEqual([
      { chargeId: 7, amount: 10 },
      { chargeId: 8, amount: 5 },
      { chargeId: 9, amount: 3 }
    ]);
  });

  it('sends the fees of another product on Edit, and the account charges again after going back', async () => {
    setUp({ sharesAccountAndTemplate: clone(accountAndTemplate) });
    const { fixture, page } = await render(EditSharesAccountComponent);
    const pickProduct = async (productId: number) => {
      page.sharesAccountDetailsForm.patchValue({ productId });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      page.submit();
      return JSON.parse(JSON.stringify(sharesService.updateSharesAccount.mock.lastCall[1]));
    };

    const withOtherProduct = await pickProduct(2);
    const backOnAccountProduct = await pickProduct(1);

    expect(withOtherProduct.productId).toBe(2);
    expect(withOtherProduct.charges).toEqual([{ chargeId: 9, amount: 3 }]);
    expect(backOnAccountProduct.charges).toEqual([
      { chargeId: 7, amount: 10 },
      { chargeId: 8, amount: 5 },
      { chargeId: 9, amount: 3 }
    ]);
  });

  /** Edit page where each product template comes back only when the test sends it. */
  async function renderEditWithHeldAnswers() {
    setUp({ sharesAccountAndTemplate: clone(accountAndTemplate) });
    const answers: Record<string, Subject<any>> = {};
    sharesService.getSharesAccountTemplate.mockImplementation(
      (clientId: string, productId: string) => (answers[productId] = new Subject())
    );
    const rendered = await render(EditSharesAccountComponent);
    const pickProductTwo = () => rendered.page.sharesAccountDetailsForm.patchValue({ productId: 2 });
    const submit = () => {
      rendered.fixture.detectChanges();
      rendered.page.submit();
      return JSON.parse(JSON.stringify(sharesService.updateSharesAccount.mock.calls[0][1]));
    };
    return { answers, pickProductTwo, submit };
  }

  it('sends the fees of the picked product on Edit when its answer comes before the one for the account product', async () => {
    const { answers, pickProductTwo, submit } = await renderEditWithHeldAnswers();

    // The template of the account's product (1) is still loading when the user picks product 2.
    pickProductTwo();
    answers['2'].next(productTemplate('2'));
    answers['1'].next(productTemplate('1'));

    expect(submit().charges).toEqual([{ chargeId: 9, amount: 3 }]);
  });

  it('still loads another product on Edit after the template of the account product failed', async () => {
    const { answers, pickProductTwo, submit } = await renderEditWithHeldAnswers();

    answers['1'].error(new Error('Server error'));
    pickProductTwo();
    answers['2'].next(productTemplate('2'));

    expect(submit().charges).toEqual([{ chargeId: 9, amount: 3 }]);
  });

  it('goes back to the account product on Edit when the template of another product fails', async () => {
    const { answers, pickProductTwo, submit } = await renderEditWithHeldAnswers();

    answers['1'].next(productTemplate('1'));
    pickProductTwo();
    answers['2'].error(new Error('Server error'));

    const body = submit();
    expect(body.productId).toBe(1);
    expect(body.charges).toEqual([
      { chargeId: 7, amount: 10 },
      { chargeId: 8, amount: 5 },
      { chargeId: 9, amount: 3 }
    ]);
  });
});
