/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CdkStepper } from '@angular/cdk/stepper';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { SettingsService } from 'app/settings/settings.service';
import { FixedDepositAccountSettingsStepComponent } from './fixed-deposit-account-settings-step.component';

describe('FixedDepositAccountSettingsStepComponent', () => {
  /** The parts of the product template for client 12 that this step reads. */
  const productTemplate = {
    minDepositTerm: 1,
    minDepositTermType: { id: 2 },
    maxDepositTerm: 60,
    maxDepositTermType: { id: 2 },
    preClosurePenalApplicable: false,
    withHoldTax: false,
    savingsAccounts: [{ id: 13, accountNo: '000000013' }],
    maturityInstructionOptions: [
      { id: 100, value: 'Withdraw Deposit' },
      { id: 200, value: 'Transfer to Savings' },
      { id: 300, value: 'Re-Invest Maturity Amount' },
      { id: 400, value: 'Re-Invest Principal Only' }
    ]
  };

  function renderFixture(accountTemplate: any, product: any = productTemplate) {
    TestBed.configureTestingModule({
      imports: [
        FixedDepositAccountSettingsStepComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        // The Previous and Next buttons belong to the stepper of the page.
        { provide: CdkStepper, useValue: {} },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 11, 22) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    const fixture = TestBed.createComponent(FixedDepositAccountSettingsStepComponent);
    fixture.componentRef.setInput('fixedDepositsAccountTemplate', accountTemplate);
    fixture.componentRef.setInput('fixedDepositsAccountProductTemplate', product);
    fixture.detectChanges();
    return fixture;
  }

  function render(accountTemplate: any, product: any = productTemplate) {
    return renderFixture(accountTemplate, product).componentInstance;
  }

  it.each([
    [
      200,
      'Transfer to Savings'
    ],
    [
      400,
      'Re-Invest Principal Only'
    ]
  ])(
    'keeps the maturity instruction %s (%s) and savings account 13 on Modify Application',
    (id: number, value: string) => {
      // GET /fixeddepositaccounts/{id}?template=true sends onAccountClosure and the savings account id.
      const settings = render({
        onAccountClosure: { id, value },
        transferToSavingsId: 13,
        transferInterestToSavings: false
      }).fixedDepositAccountSettings;

      expect(settings.maturityInstructionId).toBe(id);
      expect(settings.transferToSavingsId).toBe(13);
    }
  );

  it('keeps the savings account the user picked when the instruction changes from 200 to 400', () => {
    const component = render({ onAccountClosure: { id: 200, value: 'Transfer to Savings' }, transferToSavingsId: 13 });
    const form = component.fixedDepositAccountSettingsForm;

    form.get('transferToSavingsId')!.setValue(14);
    form.get('maturityInstructionId')!.setValue(400);

    expect(component.fixedDepositAccountSettings.transferToSavingsId).toBe(14);
  });

  it('asks for a savings account only for Transfer to Savings', () => {
    // Fineract does not need a savings account for 300 and 400, so an account created through the API may have none.
    const form = render({
      onAccountClosure: { id: 300, value: 'Re-Invest Maturity Amount' }
    }).fixedDepositAccountSettingsForm;
    const transferToSavingsId = form.get('transferToSavingsId')!;

    expect(transferToSavingsId.valid).toBe(true);

    form.get('maturityInstructionId')!.setValue(200);

    expect(transferToSavingsId.hasError('required')).toBe(true);

    form.get('maturityInstructionId')!.setValue(300);

    expect(transferToSavingsId.valid).toBe(true);
  });

  it('leaves the maturity instruction empty for a new application', () => {
    const settings = render({ clientId: 12 }).fixedDepositAccountSettings;

    expect(settings.maturityInstructionId).toBeUndefined();
    expect(settings.transferToSavingsId).toBeUndefined();
  });

  describe('linked savings account', () => {
    const savedAccount = { id: 5, transferInterestToSavings: true, linkedAccount: { id: 13, accountNo: '000000013' } };

    function clickTransferInterest(fixture: any) {
      fixture.nativeElement.querySelector('[formControlName=transferInterestToSavings] input').click();
      fixture.detectChanges();
    }

    it('shows the linked account of a saved account and sends it again', async () => {
      const fixture = renderFixture(savedAccount);
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('[formControlName=linkAccountId]').textContent).toContain('000000013');
      expect(fixture.componentInstance.fixedDepositAccountSettingsForm.valid).toBe(true);
      expect(fixture.componentInstance.fixedDepositAccountSettings.linkAccountId).toBe(13);
    });

    it('sends null when the user unticks the interest transfer of a saved account', () => {
      const fixture = renderFixture(savedAccount);

      clickTransferInterest(fixture);

      const settings = fixture.componentInstance.fixedDepositAccountSettings;
      expect(settings.transferInterestToSavings).toBe(false);
      expect(settings.linkAccountId).toBeNull();
    });

    it('sends the account again when the user ticks the box back', () => {
      const fixture = renderFixture(savedAccount);

      clickTransferInterest(fixture);
      clickTransferInterest(fixture);

      expect(fixture.componentInstance.fixedDepositAccountSettings.linkAccountId).toBe(13);
    });

    it('does not remove the link when the user did not touch the box', () => {
      // Through the API an account can be linked without the interest transfer.
      const settings = render({ ...savedAccount, transferInterestToSavings: false }).fixedDepositAccountSettings;

      expect(settings).not.toHaveProperty('linkAccountId');
    });

    it('does not send null for a new account', () => {
      const fixture = renderFixture({ clientId: 12 });

      clickTransferInterest(fixture);
      clickTransferInterest(fixture);

      expect(fixture.componentInstance.fixedDepositAccountSettings).not.toHaveProperty('linkAccountId');
    });
  });

  describe('withhold tax', () => {
    const taxProduct = { ...productTemplate, withHoldTax: true, taxGroup: { id: 1, name: 'Tax Group' } };

    it('is ticked for a new account when the product has it on', () => {
      // The template of a new account is loaded before a product is selected, so it always has false.
      const fixture = renderFixture({ clientId: 12, withHoldTax: false }, taxProduct);
      const page: HTMLElement = fixture.nativeElement;
      const checkbox = page.querySelector<HTMLInputElement>('[formControlName=withHoldTax] input')!;

      expect(checkbox.checked).toBe(true);
      expect(page.querySelector<HTMLInputElement>('input[formControlName=taxGroupId]')!.value).toBe('Tax Group');

      // The user can still untick it.
      checkbox.click();
      fixture.detectChanges();

      expect(page.querySelector('input[formControlName=taxGroupId]')).toBeNull();
      expect(fixture.componentInstance.fixedDepositAccountSettings.withHoldTax).toBe(false);
    });

    it('keeps the value of a saved account', () => {
      expect(render({ id: 5, withHoldTax: false }, taxProduct).fixedDepositAccountSettings.withHoldTax).toBe(false);
    });

    it('is not sent when the product has it off', () => {
      expect(render({ clientId: 12, withHoldTax: false }).fixedDepositAccountSettings.withHoldTax).toBeUndefined();
    });
  });

  describe('penalty and term limits', () => {
    const product = {
      ...productTemplate,
      depositProductId: 7,
      minDepositTerm: 3,
      minDepositTermType: { id: 1 },
      inMultiplesOfDepositTerm: 3,
      inMultiplesOfDepositTermType: { id: 1 },
      maxDepositTerm: 24,
      maxDepositTermType: { id: 1 },
      preClosurePenalApplicable: true,
      preClosurePenalInterest: 5,
      preClosurePenalInterestOnType: { id: 2 }
    };
    // The account was created when the product had a 1% penalty and a term of 1 to 60 months.
    const savedAccount = {
      id: 5,
      depositProductId: 7,
      minDepositTerm: 1,
      minDepositTermType: { id: 2 },
      inMultiplesOfDepositTerm: 1,
      inMultiplesOfDepositTermType: { id: 2 },
      maxDepositTerm: 60,
      maxDepositTermType: { id: 2 },
      preClosurePenalApplicable: true,
      preClosurePenalInterest: 1,
      preClosurePenalInterestOnType: { id: 1 }
    };
    const accountValues = {
      minDepositTerm: 1,
      minDepositTermTypeId: 2,
      inMultiplesOfDepositTerm: 1,
      inMultiplesOfDepositTermTypeId: 2,
      maxDepositTerm: 60,
      maxDepositTermTypeId: 2,
      preClosurePenalApplicable: true,
      preClosurePenalInterest: 1,
      preClosurePenalInterestOnTypeId: 1
    };
    const productValues = {
      minDepositTerm: 3,
      minDepositTermTypeId: 1,
      inMultiplesOfDepositTerm: 3,
      inMultiplesOfDepositTermTypeId: 1,
      maxDepositTerm: 24,
      maxDepositTermTypeId: 1,
      preClosurePenalApplicable: true,
      preClosurePenalInterest: 5,
      preClosurePenalInterestOnTypeId: 2
    };

    it('keeps the values of a saved account when the product was changed later', () => {
      expect(render(savedAccount, product).fixedDepositAccountSettings).toMatchObject(accountValues);
    });

    it('does not add a penalty to a saved account that has none', () => {
      const settings = render(
        { id: 5, depositProductId: 7, preClosurePenalApplicable: false },
        product
      ).fixedDepositAccountSettings;

      expect(settings.preClosurePenalApplicable).toBe(false);
      expect(settings.preClosurePenalInterest).toBeUndefined();
    });

    it('uses the values of the product for a new account', () => {
      expect(render({ clientId: 12 }, product).fixedDepositAccountSettings).toMatchObject(productValues);
    });

    it('uses the values of another product, and the own values again when the user goes back', () => {
      const fixture = renderFixture(savedAccount, { ...product, depositProductId: 8 });
      expect(fixture.componentInstance.fixedDepositAccountSettings).toMatchObject(productValues);

      fixture.componentRef.setInput('fixedDepositsAccountProductTemplate', product);
      fixture.detectChanges();
      expect(fixture.componentInstance.fixedDepositAccountSettings).toMatchObject(accountValues);
    });
  });
  it.each([
    { owner: { clientId: 12 }, offered: true },
    { owner: { groupId: 13 }, offered: false }
  ])('offers transfers to savings: $offered for $owner', ({ owner, offered }) => {
    const fixture = renderFixture(owner);
    const component = fixture.componentInstance;

    expect(!!fixture.nativeElement.querySelector('[formControlName="transferInterestToSavings"]')).toBe(offered);
    expect(component.maturityInstructionOptions.some((option) => option.id === 200)).toBe(offered);

    component.fixedDepositAccountSettingsForm.get('maturityInstructionId')!.setValue(300);

    expect(component.fixedDepositAccountSettingsForm.contains('transferToSavingsId')).toBe(offered);
  });
});
