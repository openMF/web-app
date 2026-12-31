/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT } from '@angular/common';
import { Injectable, NgZone, OnDestroy, inject } from '@angular/core';
import { BehaviorSubject, Observable, Subject, Subscription, fromEvent, interval, merge } from 'rxjs';
import { distinctUntilChanged } from 'rxjs/operators';
import { environment } from '../../../environments/environment';
import { SessionSyncService } from '../../core/authentication/session-sync.service';

/** Events that count as the user being at the keyboard. */
const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'keydown',
  'wheel',
  'scroll',
  'touchstart',
  'pointerdown'
];

/**
 * Events fired when a page comes back after being hidden, frozen, restored from the back/forward
 * cache or left behind while the computer slept. The deadline is checked again on each of them.
 */
const WAKE_EVENTS: { target: 'document' | 'window'; name: string }[] = [
  { target: 'document', name: 'visibilitychange' },
  { target: 'document', name: 'resume' },
  { target: 'window', name: 'pageshow' },
  { target: 'window', name: 'focus' }
];

/** How often the deadline is checked while the user is signed in. */
const CHECK_INTERVAL_MS = 1000;

/** Activity is written to storage at most this often, so moving the mouse does not flood it. */
const ACTIVITY_WRITE_INTERVAL_MS = 1000;

const DEFAULT_IDLE_TIMEOUT_MS = 300000;
const DEFAULT_IDLE_WARNING_MS = 60000;

/**
 * Signs the user out after a period without activity in any tab.
 *
 * The session ends at a deadline: the last activity in any tab plus the idle timeout. The deadline
 * is checked against the clock, not against a countdown, so a tab that was frozen, throttled or
 * left asleep cannot renew a session that has already run out. Activity that arrives after the
 * deadline ends the session instead of renewing it.
 *
 * Shortly before the deadline the service announces a warning, so the user can choose to stay
 * signed in. While the warning shows, only that choice (or activity in another tab) extends the
 * session; moving the mouse over the page does not.
 */
@Injectable({
  providedIn: 'root'
})
export class IdleTimeoutService implements OnDestroy {
  private sessionSyncService = inject(SessionSyncService);
  private ngZone = inject(NgZone);
  private document = inject(DOCUMENT);

  /** Time without activity after which the session ends, in milliseconds. */
  readonly timeoutDelay = toPositiveMs(environment.session.timeout.idleTimeout, DEFAULT_IDLE_TIMEOUT_MS);

  /** How long before the deadline the warning shows, never more than half the timeout. */
  readonly warningDelay = Math.min(
    toPositiveMs(environment.session.timeout.idleWarning, DEFAULT_IDLE_WARNING_MS),
    Math.floor(this.timeoutDelay / 2)
  );

  private readonly timeout$ = new Subject<void>();
  private readonly warningDeadline = new BehaviorSubject<number | null>(null);

  /** Emits once when the session ends for inactivity. */
  readonly $onSessionTimeout: Observable<void> = this.timeout$.asObservable();

  /**
   * The time (epoch ms) at which the session will end while the warning should show, and null
   * when no warning should show.
   */
  readonly warningDeadline$: Observable<number | null> = this.warningDeadline.pipe(distinctUntilChanged());

  private active = false;
  private subscriptions?: Subscription;
  private lastActivityWrite = 0;

  /**
   * The latest activity this tab knows of, in any tab. Kept here as well as in storage, so the
   * deadline still holds when the shared record cannot be written or disappears.
   */
  private lastActivity = 0;

  /**
   * True while a new sign-in waits for its second factor or a password change. Activity then stays
   * in this tab, so it cannot extend a session that other tabs still hold.
   */
  private signInPending = false;

  /**
   * Starts the idle period of a new sign-in in this tab, so it is not measured against the time
   * left over from an earlier one. Call it before the signed-in state is announced. Other tabs are
   * told only once the sign-in is complete, see {@link completeSignIn}.
   */
  startSignIn(): void {
    this.signInPending = true;
    this.lastActivity = Date.now();
  }

  /**
   * Shares the start of a completed sign-in with other tabs. Call it before the new credentials
   * are stored, so tabs that pick them up measure from the sign-in. A sign-in that stops at a
   * second factor or a password change never reaches this point and renews nothing elsewhere.
   */
  completeSignIn(): void {
    this.signInPending = false;
    this.recordActivity(true);
  }

  /**
   * Forgets the idle time this tab kept for a sign-in that another sign-in replaced, so the session
   * this tab takes over is measured only from its own activity.
   */
  discardSignIn(): void {
    this.signInPending = false;
    this.lastActivity = 0;
  }

  /**
   * Starts watching for inactivity. A restored session (a reload, a tab the browser discarded or
   * a new tab) keeps the deadline it already had, so it ends at once if that deadline has passed.
   */
  start(): void {
    if (this.active) {
      return;
    }
    this.active = true;

    // Listeners and the check timer run outside Angular, so mouse moves and the one-second check
    // do not trigger change detection. The service enters the zone only to emit.
    this.ngZone.runOutsideAngular(() => {
      const activity$ = merge(
        ...ACTIVITY_EVENTS.map((name) => fromEvent(this.document, name, { capture: true, passive: true }))
      );
      const wake$ = merge(
        ...WAKE_EVENTS.map(({ target, name }) =>
          fromEvent(target === 'document' ? this.document : this.document.defaultView, name)
        )
      );

      this.subscriptions = new Subscription();
      this.subscriptions.add(activity$.subscribe(() => this.onUserActivity()));
      this.subscriptions.add(merge(wake$, interval(CHECK_INTERVAL_MS)).subscribe(() => this.check()));
    });

    // With no activity recorded anywhere (for example a session kept from before this version)
    // there is no deadline yet, so the count starts now. The start is stored, so reloading the page
    // again keeps this deadline instead of starting over. It is written only where no record exists,
    // so it never moves another tab's deadline.
    if (!this.readLastActivity()) {
      this.recordActivity(true);
    }
    this.check();
  }

  /** Stops watching, for example after the user signs out. */
  stop(): void {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.subscriptions?.unsubscribe();
    this.subscriptions = undefined;
    this.lastActivity = 0;
    this.signInPending = false;
    this.setWarningDeadline(null);
  }

  /**
   * Keeps the session going after the user confirms they are still there. If the deadline has
   * already passed, the session ends instead.
   */
  extend(): void {
    if (!this.active || this.check()) {
      return;
    }
    this.recordActivity(true);
    this.setWarningDeadline(null);
  }

  /**
   * Checks the deadline now. Ends the session when it has passed, and shows or clears the warning
   * otherwise.
   * @returns true when the session has ended (or is not being watched).
   */
  check(): boolean {
    if (!this.active) {
      return true;
    }

    const deadline = this.readLastActivity() + this.timeoutDelay;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      this.expire();
      return true;
    }

    this.setWarningDeadline(remaining <= this.warningDelay ? deadline : null);
    return false;
  }

  ngOnDestroy(): void {
    this.stop();
    this.timeout$.complete();
    this.warningDeadline.complete();
  }

  private onUserActivity(): void {
    // Activity after the deadline must end the session, not renew it. This is the case for a tab
    // that was frozen or asleep, whose check timer has not had a chance to run yet.
    if (this.check()) {
      return;
    }
    // While the warning shows, the user has to choose to stay signed in.
    if (this.warningDeadline.value !== null) {
      return;
    }
    this.recordActivity(false);
  }

  private recordActivity(force: boolean): void {
    const now = Date.now();
    if (!force && now - this.lastActivityWrite < ACTIVITY_WRITE_INTERVAL_MS) {
      return;
    }
    this.lastActivityWrite = now;
    this.lastActivity = now;
    if (this.signInPending) {
      return;
    }
    try {
      this.sessionSyncService.updateActivity();
    } catch {
      // The storage is full or blocked. Other tabs will not see this activity, but this tab keeps
      // counting from the time held in memory.
    }
  }

  /**
   * Returns the latest activity in any tab. A record that is missing or older than what this tab
   * already knows never moves the deadline back, and losing it does not count as new activity.
   */
  private readLastActivity(): number {
    let stored = 0;
    try {
      stored = this.sessionSyncService.getLastActivity();
    } catch {
      // The storage cannot be read; rely on the time held in memory.
    }
    this.lastActivity = Math.max(this.lastActivity, stored);
    return this.lastActivity;
  }

  private expire(): void {
    this.stop();
    this.ngZone.run(() => this.timeout$.next());
  }

  private setWarningDeadline(deadline: number | null): void {
    if (this.warningDeadline.value !== deadline) {
      this.ngZone.run(() => this.warningDeadline.next(deadline));
    }
  }
}

/**
 * Reads a duration in milliseconds from the environment, which may hold it as a string.
 * Anything that is not a number greater than zero gives the default value.
 */
function toPositiveMs(value: unknown, defaultValue: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
}
