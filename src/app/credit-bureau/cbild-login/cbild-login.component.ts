/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatCardHeader, MatCardTitle, MatCardSubtitle } from '@angular/material/card';
import { TranslateService } from '@ngx-translate/core';
import { InputPasswordComponent } from 'app/shared/input-password/input-password.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CreditBureauService } from '../credit-bureau.service';

/**
 * Sign-in card for CB-ILD Credit Bureau plugin endpoints.
 * Follows the same tab-scoped authentication pattern as TenantMasterLoginComponent.
 */
@Component({
  selector: 'mifosx-cbild-login',
  templateUrl: './cbild-login.component.html',
  styleUrls: ['./cbild-login.component.scss'],
  standalone: true,
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    InputPasswordComponent,
    MatCardHeader,
    MatCardTitle,
    MatCardSubtitle
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CbildLoginComponent {
  private formBuilder = inject(FormBuilder);
  private destroyRef = inject(DestroyRef);
  readonly creditBureauService = inject(CreditBureauService);
  private translateService = inject(TranslateService);

  readonly signedIn = output<void>();

  loginForm = this.formBuilder.group({
    username: [
      '',
      Validators.required
    ],
    password: [
      '',
      Validators.required
    ]
  });

  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  signIn(): void {
    if (this.loginForm.invalid || this.submitting()) {
      return;
    }
    const { username, password } = this.loginForm.getRawValue();
    this.submitting.set(true);
    this.errorMessage.set(null);

    this.creditBureauService
      .signIn(username, password)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.submitting.set(false))
      )
      .subscribe({
        next: () => {
          this.loginForm.reset();
          this.signedIn.emit();
        },
        error: (error: HttpErrorResponse) => {
          this.errorMessage.set(this.messageFor(error));
        }
      });
  }

  private messageFor(error: HttpErrorResponse): string {
    if (error.status === 401) {
      return this.translateService.instant('labels.cbild.auth.invalidCredentials');
    }
    if (error.status === 0 || error.status === 503) {
      return this.translateService.instant('labels.cbild.auth.serviceUnavailable');
    }
    return error?.error?.message || this.translateService.instant('labels.cbild.errors.unexpected');
  }
}
