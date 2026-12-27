/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { confirmInvestmentDiscard } from '../investment-access.service';
import { InvestmentFeedbackComponent } from '../investment-feedback.component';
import { InvestmentBeneficiary } from './investment-contracting.models';
import { InvestmentContractingState } from './investment-contracting.state';
import {
  beneficiaryShare,
  beneficiaryText,
  MAX_BENEFICIARIES,
  remainingAllocation
} from './investment-contracting-validation';
import { InvestmentContractingHistoryComponent } from './investment-contracting-history.component';

const beneficiaryFields = {
  fullName: 180,
  relationship: 80,
  identityType: 40,
  identityNumber: 80,
  contact: 160
} as const;

@Component({
  selector: 'mifosx-investment-beneficiaries',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCardModule,
    MatInputModule,
    MatFormFieldModule,
    TranslateModule,
    InvestmentFeedbackComponent,
    InvestmentContractingHistoryComponent
  ],
  styleUrls: [
    '../investment-products.scss',
    './investment-contracting-section.scss'
  ],
  templateUrl: './investment-beneficiaries.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentBeneficiariesComponent {
  readonly workflow = inject(InvestmentContractingState);
  private readonly dialog = inject(MatDialog);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  readonly locked = input(false);
  readonly editor = signal<{ beneficiary?: InvestmentBeneficiary; revision: number } | null>(null);
  /** The allocation is frozen once the application is submitted. */
  readonly canManage = computed(() => this.workflow.canManageBeneficiaries && this.workflow.editable());
  readonly maximum = MAX_BENEFICIARIES;
  readonly fields = [
    'fullName',
    'relationship',
    'identityType',
    'identityNumber',
    'contact',
    'participationPercentage'
  ] as const;
  readonly lengths = { ...beneficiaryFields, participationPercentage: 6 };
  readonly form;
  readonly share;
  readonly remaining = computed(() => {
    const allocation = this.workflow.allocation();
    return allocation ? remainingAllocation(allocation) : null;
  });
  readonly validShare = computed(() => {
    const allocation = this.workflow.allocation();
    return (
      allocation && beneficiaryShare(this.share(), allocation, this.editor()?.beneficiary?.participationPercentage)
    );
  });
  readonly changedRevision = computed(
    () => this.workflow.allocation() && this.editor()?.revision !== this.workflow.allocation()?.revision
  );

  constructor() {
    this.form = inject(FormBuilder).nonNullable.group({
      fullName: [
        '',
        [
          beneficiaryText,
          Validators.maxLength(beneficiaryFields.fullName)
        ]
      ],
      relationship: [
        '',
        [
          beneficiaryText,
          Validators.maxLength(beneficiaryFields.relationship)
        ]
      ],
      identityType: [
        '',
        [
          beneficiaryText,
          Validators.maxLength(beneficiaryFields.identityType)
        ]
      ],
      identityNumber: [
        '',
        [
          beneficiaryText,
          Validators.maxLength(beneficiaryFields.identityNumber)
        ]
      ],
      contact: [
        '',
        [
          beneficiaryText,
          Validators.maxLength(beneficiaryFields.contact)
        ]
      ],
      participationPercentage: [
        '',
        Validators.required
      ]
    });
    this.share = toSignal(this.form.controls.participationPercentage.valueChanges, { initialValue: '' });
  }

  get dirty(): boolean {
    return !!this.editor() && this.form.dirty;
  }

  edit(beneficiary?: InvestmentBeneficiary): void {
    const allocation = this.workflow.allocation();
    if (
      this.locked() ||
      !allocation ||
      !this.workflow.canManageBeneficiaries ||
      (!beneficiary && allocation.beneficiaries.length >= this.maximum)
    )
      return;
    this.confirmDiscard(() => {
      this.workflow.clearFeedback();
      this.editor.set({ beneficiary, revision: allocation.revision });
      this.form.reset(
        beneficiary
          ? {
              fullName: beneficiary.fullName,
              relationship: beneficiary.relationship,
              identityType: beneficiary.identityType,
              contact: beneficiary.contact,
              participationPercentage: beneficiary.participationPercentage
            }
          : undefined
      );
    });
  }

  close(): void {
    if (!this.workflow.saving()) this.confirmDiscard(() => this.discard());
  }

  discard(): void {
    this.editor.set(null);
    this.form.reset();
  }

  save(): void {
    const editor = this.editor();
    this.form.markAllAsTouched();
    if (!editor || this.locked() || this.changedRevision() || !this.validShare() || this.form.invalid) return;
    const input = this.form.getRawValue();
    this.workflow.saveBeneficiary(
      {
        ...input,
        fullName: input.fullName.trim(),
        relationship: input.relationship.trim(),
        identityType: input.identityType.trim(),
        identityNumber: input.identityNumber.trim(),
        contact: input.contact.trim()
      },
      editor.beneficiary?.beneficiaryId,
      () => this.discard()
    );
  }

  remove(beneficiary: InvestmentBeneficiary): void {
    const allocation = this.workflow.allocation();
    if (this.locked() || !allocation || this.editor()) return;
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          type: 'warning',
          heading: this.translate.instant('Investment.contracting.removeBeneficiary'),
          dialogContext: this.translate.instant('Investment.contracting.confirmRemove', { name: beneficiary.fullName })
        }
      })
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result) => {
        if (result?.confirm && !this.locked())
          this.workflow.retireBeneficiary(beneficiary.beneficiaryId, allocation.revision);
      });
  }

  private confirmDiscard(action: () => void): void {
    if (!this.dirty) {
      action();
      return;
    }
    confirmInvestmentDiscard(this.dialog, this.translate)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirm) => {
        if (confirm && !this.workflow.saving()) action();
      });
  }
}
