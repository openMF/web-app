/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

/** Custom Services */
import { ClientsService } from 'app/clients/clients.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ClientActionNotifierService } from '../client-action-notifier.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Undo Client Withdrawal Component
 */
@Component({
  selector: 'mifosx-undo-client-withdrawal',
  templateUrl: './undo-client-withdrawal.component.html',
  styleUrls: ['./undo-client-withdrawal.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UndoClientWithdrawalComponent implements OnInit {
  private readonly formBuilder = inject(FormBuilder);
  private readonly clientsService = inject(ClientsService);
  private readonly dateUtils = inject(Dates);
  private readonly route = inject(ActivatedRoute);
  private readonly settingsService = inject(SettingsService);
  private readonly notifier = inject(ClientActionNotifierService);
  private readonly destroyRef = inject(DestroyRef);

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Undo Client Withdrawal form. */
  undoClientWithdrawalForm: FormGroup;
  /** True from the submit until the page changes or an error comes back, so a second click cannot send it again. */
  isSubmitting = signal(false);
  /** Client Id */
  clientId: any;

  /**
   * constructor
   */
  constructor() {
    this.clientId = this.route.parent.snapshot.params['clientId'];
  }

  /**
   * Creates the undo client withdrawal form.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createUndoClientWithdrawalForm();
  }

  /**
   * Creates the undo client withdrawal form.
   */
  createUndoClientWithdrawalForm() {
    this.undoClientWithdrawalForm = this.formBuilder.group({
      reopenedDate: [
        '',
        Validators.required
      ]
    });
  }

  /**
   * Submits the form and moves the withdrawn client back to pending,
   * if successful redirects to the client.
   */
  submit() {
    if (this.isSubmitting() || this.undoClientWithdrawalForm.invalid) {
      return;
    }
    const dateFormat = this.settingsService.dateFormat;
    const reopenedDate: Date | string = this.undoClientWithdrawalForm.value.reopenedDate;
    const data = {
      reopenedDate: reopenedDate instanceof Date ? this.dateUtils.formatDate(reopenedDate, dateFormat) : reopenedDate,
      dateFormat,
      locale: this.settingsService.language.code
    };
    this.isSubmitting.set(true);
    // A late answer must not navigate a user who already left the form
    this.clientsService
      .executeClientCommand(this.clientId, 'undoWithdrawal', data)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) =>
          this.notifier.notifyAndNavigate('clients.actions.undoWithdrawal.success', this.route, response),
        error: () => {
          // The error handler interceptor already shows the reason, for example a date before the withdrawal
          this.isSubmitting.set(false);
        }
      });
  }
}
