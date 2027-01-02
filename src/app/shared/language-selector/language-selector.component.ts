/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject, Input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UntypedFormControl, ReactiveFormsModule } from '@angular/forms';
import { SubscriptSizing } from '@angular/material/form-field';
import { MatSelectTrigger } from '@angular/material/select';

/** Custom Services */
import { TranslateService } from '@ngx-translate/core';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Language selector component.
 *
 * TODO: Decision to be taken on using ngx-translate or angular-internationalization
 *       to provide language support in the application.
 */
@Component({
  selector: 'mifosx-language-selector',
  templateUrl: './language-selector.component.html',
  styleUrls: ['./language-selector.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatSelectTrigger
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LanguageSelectorComponent {
  private translateService = inject(TranslateService);
  private settingsService = inject(SettingsService);

  /** Appearance of the form field (fill, outline). Defaults to 'fill'. */
  @Input() appearance: 'fill' | 'outline' = 'fill';

  /** Show label in the form field. Defaults to true. */
  @Input() showLabel: boolean = true;

  /**
   * Whether the hint/error row below the control reserves space when empty.
   * Defaults to 'fixed', matching Angular Material. Pass 'dynamic' where the
   * selector sits in a row that has to align with something else.
   */
  @Input() subscriptSizing: SubscriptSizing = 'fixed';

  /** Class applied to the dropdown panel, for hosts that have to adapt it to where it opens. */
  @Input() panelClass = '';

  /** Width of the dropdown panel. Matches the control by default, and fits the longest name when null. */
  @Input() panelWidth: string | number | null = 'auto';

  /** Language selector form control. */
  languageSelector = new UntypedFormControl();

  /**
   * Sets the language of the application in the selector, on initial setup and when it is changed elsewhere,
   * such as in another selector on the same page.
   * @param {TranslateService} translateService Translate Service.
   */
  constructor() {
    this.languageSelector.setValue(this.currentLanguage);
    this.translateService.onLangChange
      .pipe(takeUntilDestroyed())
      .subscribe(({ lang }) => this.languageSelector.setValue(lang));
  }

  /**
   * Sets a new language to be used by the application.
   */
  setLanguage() {
    const selectedLanguage: string = this.languageSelector.value;
    if (!selectedLanguage) {
      return;
    }
    this.translateService.use(selectedLanguage);
    const shortCode = selectedLanguage.includes('-')
      ? selectedLanguage.split('-')[0]
      : selectedLanguage.substring(0, 2);
    this.settingsService.setLanguage({ name: selectedLanguage, code: shortCode });
  }

  /**
   * Returns the current language used by the application.
   * @returns {string} Current language.
   */
  get currentLanguage(): string {
    return this.translateService.currentLang;
  }

  /**
   * Returns all the languages supported by the application.
   * @return {string[]} Supported languages.
   */
  get languages(): string[] {
    return this.translateService.getLangs();
  }
}
