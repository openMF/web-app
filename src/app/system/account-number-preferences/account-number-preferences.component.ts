/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

/** Custom Imports */
import { ListPageComponent } from 'app/shared/list-page/list-page.component';
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat } from 'app/shared/list-page/list-page-format';
import { ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { SystemService } from '../system.service';

interface AccountNumberPreference extends ListItem {
  accountType?: { value: string };
  prefixType?: { value: string };
}

/**
 * Account Number Preferences component.
 */
@Component({
  selector: 'mifosx-account-number-preferences',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AccountNumberPreferencesComponent {
  private systemService = inject(SystemService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<AccountNumberPreference> = {
    title: 'labels.heading.Account Number Preferences',
    icon: 'sliders-h',
    load: () => this.systemService.getAccountNumberPreferences(),
    create: { label: 'labels.buttons.Create Preference', permission: 'CREATE_ACCOUNTNUMBERFORMAT' },
    editPermission: 'UPDATE_ACCOUNTNUMBERFORMAT',
    columns: [
      {
        id: 'accountType',
        label: 'labels.inputs.Account Type',
        value: (preference) => this.format.catalog(preference.accountType?.value)
      },
      {
        id: 'prefixType',
        label: 'labels.inputs.Prefix Type',
        value: (preference) => this.format.catalog(preference.prefixType?.value)
      }
    ],
    filters: [
      {
        id: 'prefixType',
        label: 'labels.inputs.Prefix Type',
        kind: 'select',
        value: (preference) => preference.prefixType?.value ?? '',
        optionLabel: (value) => this.format.catalog(value)
      }
    ],
    details: (preference) => [
      {
        title: 'labels.heading.Details',
        items: [{ label: 'labels.inputs.Prefix Type', value: this.format.catalog(preference.prefixType?.value) }]
      }
    ]
  };
}
