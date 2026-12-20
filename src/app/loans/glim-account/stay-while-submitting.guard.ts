/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CanDeactivateFn } from '@angular/router';

/** A page that may have sent a command whose answer has not arrived. */
export interface HasRunningCommand {
  /** True while the command has been sent and no answer has arrived. */
  isCommandRunning(): boolean;
}

/**
 * Keeps the user on the page until its command is answered. Leaving would drop the answer, and with it the notice that
 * the command may have been applied. Signing out is always allowed.
 */
export const stayWhileSubmittingGuard: CanDeactivateFn<HasRunningCommand> = (
  component,
  _currentRoute,
  _currentState,
  nextState
) => !component?.isCommandRunning?.() || /^\/login\b/.test(nextState?.url ?? '');
