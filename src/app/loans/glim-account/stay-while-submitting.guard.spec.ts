/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { describe, expect, it, jest } from '@jest/globals';

import { HasRunningCommand, stayWhileSubmittingGuard } from './stay-while-submitting.guard';

describe('stayWhileSubmittingGuard', () => {
  const currentRoute = {} as ActivatedRouteSnapshot;
  const currentState = {} as RouterStateSnapshot;

  function runGuard(component: Partial<HasRunningCommand> | null | undefined, nextUrl?: string) {
    const nextState = nextUrl === undefined ? undefined : ({ url: nextUrl } as RouterStateSnapshot);
    return stayWhileSubmittingGuard(component as HasRunningCommand, currentRoute, currentState, nextState);
  }

  it('should allow deactivation when no command is running', () => {
    const component: HasRunningCommand = { isCommandRunning: jest.fn(() => false) };

    expect(runGuard(component, '/home')).toBe(true);
    expect(component.isCommandRunning).toHaveBeenCalledTimes(1);
  });

  it('should allow deactivation when the component or isCommandRunning method is missing', () => {
    expect(runGuard(null, '/home')).toBe(true);
    expect(runGuard(undefined, '/home')).toBe(true);
    expect(runGuard({}, '/home')).toBe(true);
  });

  it.each([
    '/home',
    '/loans/123',
    '/logins',
    ''
  ])('should block deactivation when a command is running and navigating to %s', (nextUrl) => {
    const component: HasRunningCommand = { isCommandRunning: jest.fn(() => true) };

    expect(runGuard(component, nextUrl)).toBe(false);
  });

  it('should block deactivation when a command is running and nextState is undefined', () => {
    const component: HasRunningCommand = { isCommandRunning: jest.fn(() => true) };

    expect(runGuard(component, undefined)).toBe(false);
  });

  it.each([
    '/login',
    '/login?returnUrl=/home',
    '/login/reset'
  ])('should allow deactivation when a command is running and signing out to %s', (nextUrl) => {
    const component: HasRunningCommand = { isCommandRunning: jest.fn(() => true) };

    expect(runGuard(component, nextUrl)).toBe(true);
  });
});
