/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogTitle
} from '@angular/material/dialog';
import { interval } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/** Data for {@link SessionTimeoutWarningDialogComponent}. */
export interface SessionTimeoutWarningDialogData {
  /** Time (epoch ms) at which the session ends. */
  deadline: number;
}

/** What the user chose in {@link SessionTimeoutWarningDialogComponent}. */
export type SessionTimeoutWarningResult = 'stay' | 'signOut';

/**
 * Warns that the session is about to end for inactivity, counts down to the deadline and lets the
 * user stay signed in or sign out now.
 */
@Component({
  selector: 'mifosx-session-timeout-warning-dialog',
  standalone: true,
  templateUrl: './session-timeout-warning-dialog.component.html',
  styleUrls: ['./session-timeout-warning-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SessionTimeoutWarningDialogComponent {
  readonly data = inject<SessionTimeoutWarningDialogData>(MAT_DIALOG_DATA);

  private readonly now = signal(Date.now());
  private readonly deadline = signal(this.data.deadline);

  /** Whole seconds left until the session ends, never below zero. */
  readonly secondsLeft = computed(() => Math.max(0, Math.ceil((this.deadline() - this.now()) / 1000)));

  /** Time left as m:ss. */
  readonly timeLeft = computed(() => {
    const seconds = this.secondsLeft();
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  constructor() {
    interval(1000)
      .pipe(takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.now.set(Date.now()));
  }

  /**
   * Moves the deadline the countdown runs to, for example after another tab kept the session going
   * while this tab was frozen with the warning open.
   * @param {number} deadline Time (epoch ms) at which the session ends.
   */
  setDeadline(deadline: number): void {
    this.deadline.set(deadline);
    this.now.set(Date.now());
  }
}
