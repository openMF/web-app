/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Locator, expect } from '@playwright/test';

import { BasePage } from './BasePage';
import { LOGOUT_SELECTORS } from '../config/selectors';
import { ROUTES } from '../config/routes';
import { BEHAVIOR } from '../config/behavior';

/**
 * LogoutPage — the sign-out action and its confirmation dialog.
 *
 * Has the same methods as the page object of the React app, so the
 * logout spec is the same file in both repos.
 *
 * Consumes Layer-2 contracts:
 *   - selectors: `LOGOUT_SELECTORS`
 *   - routes:    `ROUTES.home`, `ROUTES.login`
 *   - behavior:  `BEHAVIOR.authStorageKey`
 */
export class LogoutPage extends BasePage {
  readonly url = ROUTES.home;

  // ── Locators ───────────────────────────────────────────────────────

  get userMenuButton(): Locator {
    return this.page.getByRole('button', { name: LOGOUT_SELECTORS.userMenuButton });
  }

  get signOutMenuItem(): Locator {
    return this.page.locator(LOGOUT_SELECTORS.signOutMenuItem);
  }

  get dialog(): Locator {
    return this.page.locator(LOGOUT_SELECTORS.dialogTitle);
  }

  get confirmButton(): Locator {
    return this.page.locator(LOGOUT_SELECTORS.confirmButton);
  }

  get cancelButton(): Locator {
    return this.page.locator(LOGOUT_SELECTORS.cancelButton);
  }

  // ── Actions ────────────────────────────────────────────────────────

  /** Opens the confirmation without signing out yet. */
  async requestLogout(): Promise<void> {
    await this.closeLoginNotice();
    await this.userMenuButton.click();
    await this.signOutMenuItem.click();
  }

  /**
   * Opens the confirmation from the toolbar user menu.
   *
   * In this app the toolbar menu is the only sign-out control that is
   * always on screen, so this is the same path as {@link requestLogout}.
   * The React app has a second control in its sidebar.
   */
  async requestLogoutFromNavbar(): Promise<void> {
    await this.requestLogout();
  }

  async confirmLogout(): Promise<void> {
    await this.confirmButton.click();
  }

  async cancelLogout(): Promise<void> {
    await this.cancelButton.click();
  }

  /** Dismisses the confirmation with the keyboard, as a user would. */
  async dismissWithEscape(): Promise<void> {
    await this.page.keyboard.press('Escape');
  }

  async assertDialogVisible(): Promise<void> {
    await expect(this.dialog).toBeVisible();
    await expect(this.confirmButton).toBeVisible();
    await expect(this.cancelButton).toBeVisible();
  }

  async assertDialogHidden(): Promise<void> {
    await expect(this.dialog).toBeHidden();
  }

  /**
   * Asserts the session is intact: still on home with the stored
   * credentials in place. The credentials check is what proves the
   * dialog did not sign the user out. The URL alone has not changed
   * yet when this runs.
   */
  async assertStillSignedIn(): Promise<void> {
    await expect(this.page).toHaveURL(/\/#\/home(\?.*)?$/);
    await expect.poll(() => this.readCredentials()).not.toBeNull();
  }

  async assertSignedOut(): Promise<void> {
    await expect(this.page).toHaveURL(/\/#\/login(\?.*)?$/);
    await expect.poll(() => this.readCredentials()).toBeNull();
  }

  /**
   * Closes the notice dialog the app opens after a login, when it is
   * there. Its backdrop covers the toolbar.
   */
  private async closeLoginNotice(): Promise<void> {
    const closeButton = this.page.locator(LOGOUT_SELECTORS.loginNoticeCloseButton);
    if (await closeButton.isVisible().catch(() => false)) {
      await closeButton.click();
      await expect(closeButton).toBeHidden();
    }
  }

  /** Reads the stored credentials from either storage. */
  private readCredentials(): Promise<string | null> {
    return this.page.evaluate(
      (key) => sessionStorage.getItem(key) ?? localStorage.getItem(key),
      BEHAVIOR.authStorageKey
    );
  }
}
