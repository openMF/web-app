/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';

import { environment } from '../../../environments/environment';
import { SessionSyncService } from '../../core/authentication/session-sync.service';
import { IdleTimeoutService } from './idle-timeout.service';

/** Shared activity record, standing in for the one other tabs write to localStorage. */
class FakeSessionSyncService {
  lastActivity = 0;
  updateActivity = jest.fn(() => {
    this.lastActivity = Date.now();
  });
  getLastActivity = jest.fn(() => this.lastActivity);
}

const MINUTE = 60 * 1000;

describe('IdleTimeoutService', () => {
  let service: IdleTimeoutService;
  let sessionSync: FakeSessionSyncService;
  let timeouts: number;
  let warnings: (number | null)[];

  /** Moves the clock without running timers, as for a frozen tab or a sleeping computer. */
  function freezeFor(ms: number): void {
    jest.setSystemTime(Date.now() + ms);
  }

  function moveMouse(): void {
    document.dispatchEvent(new MouseEvent('mousemove'));
  }

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-16T09:00:00Z'));

    TestBed.configureTestingModule({
      providers: [{ provide: SessionSyncService, useClass: FakeSessionSyncService }]
    });
    service = TestBed.inject(IdleTimeoutService);
    sessionSync = TestBed.inject(SessionSyncService) as unknown as FakeSessionSyncService;

    timeouts = 0;
    warnings = [];
    service.$onSessionTimeout.subscribe(() => timeouts++);
    service.warningDeadline$.subscribe((deadline) => warnings.push(deadline));
  });

  afterEach(() => {
    service.stop();
    jest.useRealTimers();
  });

  it('reads the timeout and the warning', () => {
    expect(service.timeoutDelay).toBe(5 * MINUTE);
    expect(service.warningDelay).toBe(1 * MINUTE);
  });

  it('caps the warning at half of the timeout', () => {
    const timeout = environment.session.timeout;
    const original = { ...timeout };
    timeout.idleTimeout = MINUTE;
    timeout.idleWarning = MINUTE;
    try {
      const shortService = TestBed.runInInjectionContext(() => new IdleTimeoutService());
      expect(shortService.timeoutDelay).toBe(MINUTE);
      expect(shortService.warningDelay).toBe(MINUTE / 2);
    } finally {
      Object.assign(timeout, original);
    }
  });

  it('keeps the deadline of a restored session instead of renewing it', () => {
    sessionSync.lastActivity = Date.now() - 2 * MINUTE;

    service.start();
    expect(sessionSync.updateActivity).not.toHaveBeenCalled();

    jest.advanceTimersByTime(3 * MINUTE);
    expect(timeouts).toBe(1);
  });

  it('ends a restored session at once when its deadline has already passed', () => {
    // For example a reload after the laptop slept, or a tab the browser discarded.
    sessionSync.lastActivity = Date.now() - 3 * 60 * MINUTE;

    service.start();

    expect(timeouts).toBe(1);
    expect(sessionSync.updateActivity).not.toHaveBeenCalled();
  });

  it('measures a new sign-in from the sign-in, not from an old record', () => {
    sessionSync.lastActivity = Date.now() - 3 * 60 * MINUTE;

    service.startSignIn();
    service.start();
    jest.advanceTimersByTime(5 * MINUTE - 1000);
    expect(timeouts).toBe(0);

    jest.advanceTimersByTime(1000);
    expect(timeouts).toBe(1);
  });

  it('shares a sign-in with other tabs only once it is complete', () => {
    service.startSignIn();
    service.start();
    expect(sessionSync.updateActivity).not.toHaveBeenCalled();

    service.completeSignIn();
    expect(sessionSync.lastActivity).toBe(Date.now());
  });

  it('keeps activity in this tab while the sign-in waits for a second factor', () => {
    service.startSignIn();
    service.start();
    jest.advanceTimersByTime(2000);

    moveMouse(); // typing the one-time password
    expect(sessionSync.updateActivity).not.toHaveBeenCalled();

    service.completeSignIn();
    expect(sessionSync.updateActivity).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(2000);
    moveMouse();
    expect(sessionSync.updateActivity).toHaveBeenCalledTimes(2);
  });

  it('measures a session taken over from another tab only from that session', () => {
    sessionSync.lastActivity = Date.now(); // the other tab's sign-in
    jest.advanceTimersByTime(4 * MINUTE);
    service.startSignIn(); // a sign-in here, then abandoned for the other tab's
    service.start();

    service.discardSignIn();
    jest.advanceTimersByTime(MINUTE);

    expect(timeouts).toBe(1);
  });

  it('starts counting when no activity was ever recorded, and stores that start', () => {
    // For example a session kept from before this version.
    service.start();
    expect(sessionSync.updateActivity).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(5 * MINUTE - 1000);
    expect(timeouts).toBe(0);

    jest.advanceTimersByTime(1000);
    expect(timeouts).toBe(1);
  });

  it('does not grant a new timeout when the page is reloaded again', () => {
    service.start(); // no record yet, so the count starts and is stored
    jest.advanceTimersByTime(3 * MINUTE);

    // A reload: the service starts again from what is stored.
    service.stop();
    service.start();
    expect(sessionSync.updateActivity).toHaveBeenCalledTimes(1);

    jest.advanceTimersByTime(2 * MINUTE);
    expect(timeouts).toBe(1);
  });

  it('still times out when the activity cannot be written', () => {
    sessionSync.updateActivity.mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    service.start();
    jest.advanceTimersByTime(3 * MINUTE);
    moveMouse(); // kept in memory, so the deadline moves to 8 minutes

    jest.advanceTimersByTime(5 * MINUTE - 1000);
    expect(timeouts).toBe(0);

    jest.advanceTimersByTime(1000);
    expect(timeouts).toBe(1);
  });

  it('does not treat a lost activity record as new activity', () => {
    service.start();
    jest.advanceTimersByTime(4 * MINUTE + 30 * 1000);

    sessionSync.lastActivity = 0; // the record was removed, for example the storage was cleared
    jest.advanceTimersByTime(30 * 1000);

    expect(timeouts).toBe(1);
    expect(sessionSync.updateActivity).toHaveBeenCalledTimes(1); // only the one from start()
  });

  it('times out after the idle timeout when nothing happens', () => {
    service.start();

    jest.advanceTimersByTime(5 * MINUTE - 1000);
    expect(timeouts).toBe(0);

    jest.advanceTimersByTime(1000);
    expect(timeouts).toBe(1);
  });

  it('keeps the session while the user is active', () => {
    service.start();

    for (let i = 0; i < 10; i++) {
      jest.advanceTimersByTime(3 * MINUTE);
      moveMouse();
    }

    expect(timeouts).toBe(0);
  });

  it('ends the session instead of renewing it when activity comes after the deadline', () => {
    service.start();

    // The tab is frozen for two hours: its timers do not run, so nothing has timed out yet.
    freezeFor(2 * 60 * MINUTE);
    moveMouse();

    expect(timeouts).toBe(1);
    expect(sessionSync.updateActivity).toHaveBeenCalledTimes(1); // only the one from start()
  });

  it('ends the session when a frozen tab becomes visible again', () => {
    service.start();

    freezeFor(10 * MINUTE);
    document.dispatchEvent(new Event('visibilitychange'));

    expect(timeouts).toBe(1);
  });

  it('ends the session when the page is restored from the back/forward cache', () => {
    service.start();

    freezeFor(10 * MINUTE);
    window.dispatchEvent(new Event('pageshow'));

    expect(timeouts).toBe(1);
  });

  it('does not end the session when another tab was active', () => {
    service.start();

    freezeFor(10 * MINUTE);
    sessionSync.lastActivity = Date.now() - 1000;
    moveMouse();

    expect(timeouts).toBe(0);
  });

  it('warns one minute before the deadline with the deadline itself', () => {
    service.start();
    const deadline = Date.now() + 5 * MINUTE;

    jest.advanceTimersByTime(4 * MINUTE - 1000);
    expect(warnings).toEqual([null]);

    jest.advanceTimersByTime(1000);
    expect(warnings).toEqual([
      null,
      deadline
    ]);
  });

  it('does not let passive activity dismiss the warning', () => {
    service.start();
    jest.advanceTimersByTime(4 * MINUTE);
    sessionSync.updateActivity.mockClear();

    moveMouse();
    jest.advanceTimersByTime(1000);

    expect(sessionSync.updateActivity).not.toHaveBeenCalled();
    expect(warnings[warnings.length - 1]).not.toBeNull();

    jest.advanceTimersByTime(MINUTE);
    expect(timeouts).toBe(1);
  });

  it('extends the session and clears the warning when the user chooses to stay', () => {
    service.start();
    jest.advanceTimersByTime(4 * MINUTE + 30 * 1000);

    service.extend();

    expect(warnings[warnings.length - 1]).toBeNull();
    jest.advanceTimersByTime(4 * MINUTE);
    expect(timeouts).toBe(0);
  });

  it('does not extend a session whose deadline has already passed', () => {
    service.start();
    jest.advanceTimersByTime(4 * MINUTE);

    freezeFor(2 * MINUTE);
    service.extend();

    expect(timeouts).toBe(1);
  });

  it('clears the warning when another tab becomes active', () => {
    service.start();
    jest.advanceTimersByTime(4 * MINUTE);
    expect(warnings[warnings.length - 1]).not.toBeNull();

    sessionSync.lastActivity = Date.now();
    jest.advanceTimersByTime(1000);

    expect(warnings[warnings.length - 1]).toBeNull();
  });

  it('stops watching after stop()', () => {
    service.start();
    service.stop();

    jest.advanceTimersByTime(10 * MINUTE);
    freezeFor(10 * MINUTE);
    moveMouse();

    expect(timeouts).toBe(0);
  });

  it('throttles activity writes while the user keeps moving the mouse', () => {
    service.start();
    sessionSync.updateActivity.mockClear();

    jest.advanceTimersByTime(1000);
    for (let i = 0; i < 50; i++) {
      moveMouse();
    }

    expect(sessionSync.updateActivity).toHaveBeenCalledTimes(1);
  });
});
