/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDivider } from '@angular/material/divider';
import { MatStepperNext, MatStepperPrevious } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

import {
  NumberRange,
  numberRange,
  outOfRangeMessageKey,
  withinRangeValidator
} from 'app/shared/validators/within-range.validator';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { JlgMember, JlgMemberLoan, JlgMemberVariation, memberDefault, toNumber } from '../bulk-jlg-loans.model';

type MemberForm = FormGroup<{
  loanPurposeId: FormControl<number | null>;
  principal: FormControl<number | null>;
  numberOfRepayments: FormControl<number | null>;
  interestRatePerPeriod: FormControl<number | null>;
  externalId: FormControl<string | null>;
  linkAccountId: FormControl<number | null>;
}>;

/** Terms that can differ per member and start from the Terms step. */
type MemberTerm = 'principal' | 'numberOfRepayments' | 'interestRatePerPeriod';

interface MemberRow {
  member: JlgMember;
  selected: boolean;
  form: MemberForm;
}

interface LinkedSavingsOption {
  id: number;
  clientId: number;
  accountNo: string;
  productName: string;
}

/**
 * Step of the bulk JLG loan application that picks the members who get a loan and sets the terms of each loan.
 */
@Component({
  selector: 'mifosx-bulk-jlg-members',
  templateUrl: './bulk-jlg-members.component.html',
  styleUrl: './bulk-jlg-members.component.scss',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    MatDivider,
    MatStepperPrevious,
    MatStepperNext,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BulkJlgMembersComponent implements OnChanges {
  /** Active members of the group. */
  @Input() members: JlgMember[] = [];
  /** Template of the chosen product, with the savings accounts and the borrower cycle terms of every member. */
  @Input() productTemplate: any = null;
  /** Principal of the Terms step. */
  @Input() principal: unknown = null;
  /** Number of repayments of the Terms step. */
  @Input() numberOfRepayments: unknown = null;
  /** Interest rate of the Terms step, or null when the rate can not be set per loan. */
  @Input() interestRatePerPeriod: unknown = null;
  /** Whether the tranches of the Terms step fix the principal of every loan. */
  @Input() principalFromTranches = false;

  rows: MemberRow[] = [];

  /** Ranges of the product. Fineract takes them from the borrower cycle when the product uses it. */
  private limits: Record<MemberTerm, NumberRange> = {
    principal: {},
    numberOfRepayments: {},
    interestRatePerPeriod: {}
  };

  readonly outOfRangeMessageKey = outOfRangeMessageKey;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['members']) {
      this.rows = (this.members ?? []).map((member) => ({ member, selected: false, form: this.createForm() }));
    }
    if (changes['productTemplate']) {
      this.applyProduct();
    }
    this.rows.forEach((row) => this.applyDefaults(row));
  }

  /** The loans of the members picked. */
  get loans(): JlgMemberLoan[] {
    return this.rows
      .filter((row) => row.selected)
      .map(({ member, form }) => {
        const value = form.getRawValue();
        return { member, ...value, externalId: value.externalId?.trim() || null };
      });
  }

  /** Whether at least one member is picked and every loan is complete. */
  get isValid(): boolean {
    const selected = this.rows.filter((row) => row.selected);
    return selected.length > 0 && selected.every((row) => row.form.valid);
  }

  get allSelected(): boolean {
    return this.rows.length > 0 && this.rows.every((row) => row.selected);
  }

  get someSelected(): boolean {
    return !this.allSelected && this.rows.some((row) => row.selected);
  }

  get currencyCode(): string {
    return this.productTemplate?.currency?.code ?? '';
  }

  get showInterestRate(): boolean {
    return toNumber(this.interestRatePerPeriod) !== null;
  }

  toggleAll(selected: boolean): void {
    this.rows.forEach((row) => (row.selected = selected));
  }

  /** Savings accounts of one member. Fineract refuses the account of someone else. */
  savingsOptions(member: JlgMember): LinkedSavingsOption[] {
    return (this.productTemplate?.accountLinkingOptions ?? []).filter(
      (account: LinkedSavingsOption) => account.clientId === member.id
    );
  }

  private createForm(): MemberForm {
    const withinLimits = (term: MemberTerm) => withinRangeValidator(() => this.limits[term]);
    return new FormGroup({
      loanPurposeId: new FormControl<number | null>(null),
      principal: new FormControl<number | null>(null, [
        Validators.required,
        // The smallest amount of the currency: Fineract would round a smaller one to zero.
        (control) => Validators.min(10 ** -(this.productTemplate?.currency?.decimalPlaces ?? 2))(control),
        withinLimits('principal')
      ]),
      numberOfRepayments: new FormControl<number | null>(null, [
        Validators.required,
        Validators.min(1),
        Validators.pattern(/^\d+$/),
        withinLimits('numberOfRepayments')
      ]),
      interestRatePerPeriod: new FormControl<number | null>(null, [
        Validators.required,
        Validators.min(0),
        withinLimits('interestRatePerPeriod')
      ]),
      externalId: new FormControl<string | null>(null),
      linkAccountId: new FormControl<number | null>(null)
    });
  }

  /** Another product has other limits, purposes and savings accounts, so what was entered per member starts over. */
  private applyProduct(): void {
    const product = this.productTemplate?.product;
    const usesBorrowerCycle = !!product?.useBorrowerCycle;
    this.limits = {
      principal: usesBorrowerCycle ? {} : numberRange(product?.minPrincipal, product?.maxPrincipal),
      numberOfRepayments: usesBorrowerCycle
        ? {}
        : numberRange(product?.minNumberOfRepayments, product?.maxNumberOfRepayments),
      interestRatePerPeriod: usesBorrowerCycle
        ? {}
        : numberRange(product?.minInterestRatePerPeriod, product?.maxInterestRatePerPeriod)
    };
    this.rows.forEach(({ form }) => form.reset({ externalId: form.value.externalId }));
  }

  /** Fills the terms the user has not changed for this member. */
  private applyDefaults({ member, form }: MemberRow): void {
    const variation: JlgMemberVariation = this.productTemplate?.memberVariations?.[member.id] ?? {};
    const defaults: Record<MemberTerm, number | null> = {
      principal: this.principalFromTranches
        ? toNumber(this.principal)
        : memberDefault(this.principal, this.productTemplate?.principal, variation.principal),
      numberOfRepayments: memberDefault(
        this.numberOfRepayments,
        this.productTemplate?.numberOfRepayments,
        variation.numberOfRepayments
      ),
      interestRatePerPeriod: memberDefault(
        this.interestRatePerPeriod,
        this.productTemplate?.interestRatePerPeriod,
        variation.interestRatePerPeriod
      )
    };
    const fixed: Record<MemberTerm, boolean> = {
      principal: this.principalFromTranches,
      numberOfRepayments: false,
      interestRatePerPeriod: !this.showInterestRate
    };
    (Object.keys(defaults) as MemberTerm[]).forEach((term) => {
      const control = form.controls[term];
      if (fixed[term]) {
        control.reset(term === 'interestRatePerPeriod' ? null : defaults[term]);
        control.disable();
        return;
      }
      control.enable();
      if (control.pristine) {
        control.setValue(defaults[term]);
      }
    });
  }
}
