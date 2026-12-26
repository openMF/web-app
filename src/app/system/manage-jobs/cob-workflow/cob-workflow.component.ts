/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnDestroy, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { SystemService } from 'app/system/system.service';
import { environment } from '../../../../environments/environment';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { LoanLockedComponent } from './loan-locked/loan-locked.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

@Component({
  selector: 'mifosx-cob-workflow',
  templateUrl: './cob-workflow.component.html',
  styleUrls: ['./cob-workflow.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    LoanLockedComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CobWorkflowComponent implements OnDestroy {
  private systemService = inject(SystemService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  /** Seconds between two status checks while the catch-up is running */
  waitTime = environment.waitTimeForCOBCatchUp || 30;
  /** Process running flag */
  isCatchUpRunning = true;
  /** Timer of the next status check */
  timer: any;
  /** Status request in progress */
  private statusRequest: Subscription;
  /** Whether the status was loaded at least once */
  private statusLoaded = false;

  ngOnDestroy() {
    clearTimeout(this.timer);
  }

  /** Updates the status, and checks it again later while the catch-up is running. */
  getCOBCatchUpStatus(): void {
    // An older answer must not replace a newer one.
    this.statusRequest?.unsubscribe();
    this.statusRequest = this.systemService
      .getCOBCatchUpStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: any) => this.setCatchUpRunning(response.catchUpRunning),
        error: () => {
          // Without any status yet, it is not known whether there is something to wait for.
          if (this.statusLoaded) {
            this.scheduleNextCheck();
          }
        }
      });
  }

  runCatchUp(): void {
    this.systemService
      .runCOBCatchUp()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.setCatchUpRunning(true);
      });
  }

  private setCatchUpRunning(running: boolean): void {
    this.statusRequest?.unsubscribe();
    this.statusLoaded = true;
    this.isCatchUpRunning = running;
    this.cdr.markForCheck();
    this.scheduleNextCheck();
  }

  private scheduleNextCheck(): void {
    clearTimeout(this.timer);
    if (this.isCatchUpRunning) {
      this.timer = setTimeout(() => this.getCOBCatchUpStatus(), this.waitTime * 1000);
    }
  }
}
