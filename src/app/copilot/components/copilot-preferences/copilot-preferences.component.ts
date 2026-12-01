/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

/**
 * The Preferences tab: the choices an officer can make about the panel, and a plain account
 * of what it does with their clients' details.
 *
 * <p>It rendered a heading and nothing else, so a quarter of the navigation went nowhere.
 * Everything offered here changes something real. Nothing is a stub.
 */
@Component({
  selector: 'mifosx-copilot-preferences',
  imports: [TranslateModule],
  templateUrl: './copilot-preferences.component.html',
  styleUrls: ['./copilot-preferences.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CopilotPreferencesComponent {
  /** Whether the panel opens filling the window. */
  @Input() isFullScreen = false;
  /**
   * Whether conversations are kept in Fineract for this officer. Without a gateway, or without
   * READ on the record, they are not, and the panel should not say they are.
   */
  @Input() historyKeptInFineract = false;

  @Output() fullScreenToggled = new EventEmitter<void>();
}
