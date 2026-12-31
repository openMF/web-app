/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { filter } from 'rxjs';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { ServicingMoneyPipe } from '../investment-management/investment-management.shared';
import { ApprovalConfirmation, ApprovalRequest } from './investment-contracting.models';
import { InvestmentContractingBlockersComponent } from './investment-contracting-blockers.component';
import { InvestmentContractingState } from './investment-contracting.state';

const CONFIRMATION_FIELDS = {
  CUSTOMER_COMPLIANCE: 'customerComplianceConfirmed',
  BENEFICIARY_REVIEW: 'beneficiaryReviewConfirmed',
  CONTRACT_SIGNATURE: 'contractSignatureConfirmed'
} as const satisfies Record<ApprovalConfirmation, keyof ApprovalRequest>;

/** Steps of the procedure itself; the submission takes care of them. */
const PROCEDURE = [
  'SUBMISSION_REQUIRED',
  'INDEPENDENT_AUTHORIZER_REQUIRED'
];

/** Submission by the preparer, then authorization by someone else. Only the authorization moves money. */
@Component({
  selector: 'mifosx-investment-authorization',
  imports: [
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    ReactiveFormsModule,
    TranslateModule,
    ServicingMoneyPipe,
    InvestmentContractingBlockersComponent
  ],
  styleUrls: [
    '../investment-products.scss',
    './investment-contracting-section.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let app = workflow.application();
    @let readiness = workflow.readiness();
    @if (app && readiness && app.applicationStatus === 'DRAFT') {
      <section class="investment-section">
        <h3>{{ 'Investment.contracting.submission' | translate }}</h3>
        @if (readiness.readyForSubmission) {
          <p>{{ 'Investment.contracting.submissionReady' | translate }}</p>
          @if (workflow.canSubmit) {
            <button mat-flat-button color="primary" type="button" [disabled]="locked()" (click)="submit()">
              {{ 'Investment.contracting.submit' | translate }}
            </button>
          } @else {
            <p class="notice" role="status">{{ 'Investment.contracting.submitForbidden' | translate }}</p>
          }
          @if (laterBlockers().length) {
            <p>{{ 'Investment.contracting.authorizationLater' | translate }}</p>
            <mifosx-investment-contracting-blockers
              current="readiness"
              [blockers]="laterBlockers()"
              (goTo)="goTo.emit($event)"
            />
          }
        } @else {
          <p>{{ 'Investment.contracting.submissionBlocked' | translate }}</p>
          <mifosx-investment-contracting-blockers
            current="readiness"
            [blockers]="readiness.submissionBlockers"
            (goTo)="goTo.emit($event)"
          />
        }
      </section>
    } @else if (app && readiness && app.applicationStatus === 'PENDING_AUTHORIZATION') {
      <section class="investment-section">
        <h3>{{ 'Investment.contracting.authorization' | translate }}</h3>
        <p>
          {{ 'Investment.contracting.authorizationPending' | translate }}
          <strong>{{
            app.request.investmentAmount | servicingMoney: app.currencyCode : workflow.investment()?.currencyDigits
          }}</strong>
        </p>
        <mifosx-investment-contracting-blockers
          current="readiness"
          [blockers]="readiness.approvalBlockers"
          (goTo)="goTo.emit($event)"
        />
        <form [formGroup]="form" (ngSubmit)="authorize()">
          @if (workflow.canApprove && readiness.readyForApproval) {
            <fieldset>
              <legend>{{ 'Investment.contracting.confirmations' | translate }}</legend>
              @for (confirmation of confirmations(); track confirmation.field) {
                <div>
                  <mat-checkbox [formControlName]="confirmation.field">
                    {{ 'Investment.contracting.confirm.' + confirmation.code | translate }}
                  </mat-checkbox>
                </div>
              }
            </fieldset>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'Investment.contracting.note' | translate }}</mat-label>
              <input matInput formControlName="note" maxlength="500" autocomplete="off" />
            </mat-form-field>
            <div class="section-actions">
              <button mat-flat-button color="primary" type="submit" [disabled]="locked() || !confirmed()">
                {{ 'Investment.contracting.authorize' | translate }}
              </button>
            </div>
          } @else if (!workflow.canApprove) {
            <p role="status">{{ 'Investment.contracting.awaitingAuthorizer' | translate }}</p>
          }
        </form>
        @if (canSendBack()) {
          <form class="section-actions" [formGroup]="returnForm" (ngSubmit)="sendBack()">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'Investment.contracting.returnReason' | translate }}</mat-label>
              <input matInput formControlName="reason" maxlength="500" autocomplete="off" />
            </mat-form-field>
            <button mat-stroked-button type="submit" [disabled]="locked() || returnForm.invalid">
              {{
                (preparer() ? 'Investment.contracting.recall' : 'Investment.contracting.returnForCorrection')
                  | translate
              }}
            </button>
          </form>
        }
      </section>
    }
  `
})
export class InvestmentAuthorizationComponent {
  readonly workflow = inject(InvestmentContractingState);
  private readonly dialog = inject(MatDialog);
  private readonly translate = inject(TranslateService);
  readonly locked = input(false);
  readonly goTo = output<number>();

  readonly form;
  readonly returnForm;
  private readonly attested;
  /** The backend names the reviews this application needs; nothing is attested by default. */
  readonly confirmations = computed(() =>
    (this.workflow.readiness()?.requiredConfirmations ?? [])
      .filter((code) => code in CONFIRMATION_FIELDS)
      .map((code) => ({ code, field: CONFIRMATION_FIELDS[code] }))
  );
  readonly confirmed = computed(() => {
    const values = this.attested();
    return this.confirmations().every(({ field }) => values[field]);
  });
  /** What does not stop the submission but would stop the authorization, such as the balance. */
  readonly laterBlockers = computed(() => {
    const readiness = this.workflow.readiness();
    return (readiness?.approvalBlockers ?? []).filter(
      (code) => !readiness!.submissionBlockers.includes(code) && !PROCEDURE.includes(code)
    );
  });
  /** Whoever prepared the application may recall it but never authorize it. */
  readonly preparer = computed(
    () => !!this.workflow.readiness()?.approvalBlockers.includes('INDEPENDENT_AUTHORIZER_REQUIRED')
  );
  readonly canSendBack = computed(() => (this.preparer() ? this.workflow.canSubmit : this.workflow.canApprove));

  constructor() {
    const fb = inject(FormBuilder);
    this.form = fb.nonNullable.group({
      customerComplianceConfirmed: false,
      beneficiaryReviewConfirmed: false,
      contractSignatureConfirmed: false,
      note: ''
    });
    this.returnForm = fb.nonNullable.group({
      reason: [
        '',
        [
          Validators.required,
          Validators.pattern(/\S/)
        ]
      ]
    });
    this.attested = toSignal(this.form.valueChanges, { initialValue: this.form.value });
    effect(() => {
      // An attestation covers exactly the application state that was on screen when it was given.
      this.workflow.readiness();
      untracked(() => {
        this.form.reset();
        this.returnForm.reset();
      });
    });
  }

  submit(): void {
    this.confirm('Investment.contracting.submit', 'Investment.contracting.confirmSubmit').subscribe(() =>
      this.workflow.submit()
    );
  }

  authorize(): void {
    if (!this.confirmed() || this.locked()) return;
    const { note, ...values } = this.form.getRawValue();
    const approval: ApprovalRequest = Object.fromEntries(
      this.confirmations().map(({ field }) => [
        field,
        values[field]
      ])
    );
    if (note.trim()) approval.note = note.trim();
    this.confirm('Investment.contracting.authorize', 'Investment.contracting.confirmAuthorize').subscribe(() =>
      this.workflow.approve(approval)
    );
  }

  sendBack(): void {
    if (this.returnForm.valid && !this.locked()) this.workflow.sendBack(this.returnForm.getRawValue().reason.trim());
  }

  private confirm(heading: string, text: string) {
    const app = this.workflow.application();
    return this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          heading: this.translate.instant(heading),
          dialogContext: this.translate.instant(text, {
            amount: app?.request.investmentAmount,
            currency: app?.currencyCode,
            account: this.workflow.investment()?.mainAccountNo ?? app?.request.fundingAccountId
          }),
          type: 'Strong'
        }
      })
      .afterClosed()
      .pipe(filter((answer) => !!answer?.confirm));
  }
}
