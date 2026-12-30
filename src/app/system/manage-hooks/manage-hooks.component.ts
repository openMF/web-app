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
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat, dateTime } from 'app/shared/list-page/list-page-format';
import { ListBadge, ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { SystemService } from '../system.service';

interface Hook extends ListItem {
  /** Name of its template. */
  name: string;
  displayName: string;
  isActive: boolean;
  createdAt?: string | number[];
  updatedAt?: string | number[];
  events?: { actionName: string; entityName: string }[];
  config?: { fieldName: string; fieldValue: string }[];
}

/**
 * Manage Hooks component.
 */
@Component({
  selector: 'mifosx-manage-hooks',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageHooksComponent {
  private systemService = inject(SystemService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<Hook> = {
    title: 'labels.heading.Manage Hooks',
    icon: 'anchor',
    load: () => this.systemService.getHooks(),
    create: { label: 'labels.buttons.Create Hook', permission: 'CREATE_HOOK' },
    editPermission: 'UPDATE_HOOK',
    columns: [
      { id: 'displayName', label: 'labels.inputs.Hook Name', value: (hook) => hook.displayName },
      { id: 'name', label: 'labels.inputs.Hook Template', value: (hook) => this.template(hook.name) },
      {
        id: 'updatedAt',
        label: 'labels.inputs.Updated on',
        value: (hook) => this.format.date(hook.updatedAt),
        sortBy: (hook) => dateTime(hook.updatedAt)
      },
      this.format.statusColumn((hook) => this.status(hook))
    ],
    filters: [
      {
        id: 'name',
        label: 'labels.inputs.Hook Template',
        kind: 'select',
        value: (hook) => hook.name,
        optionLabel: (name) => this.template(name)
      },
      this.format.statusFilter((hook) => this.status(hook))
    ],
    // The configuration also has the token of the SMS provider, so only its harmless fields are shown.
    details: (hook) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Hook Template', value: this.template(hook.name) },
          { label: 'labels.inputs.Payload URL', value: this.field(hook, 'Payload URL') },
          { label: 'labels.inputs.Content Type', value: this.field(hook, 'Content Type') },
          { label: 'labels.inputs.Activation Date', value: this.format.date(hook.createdAt) },
          { label: 'labels.inputs.Updated on', value: this.format.date(hook.updatedAt) },
          {
            label: 'labels.inputs.Events',
            value: hook.events?.map((event) => `${event.actionName} - ${event.entityName}`).join(', ')
          }
        ]
      }
    ]
  };

  private template(name: string): string {
    return this.format.translate(`labels.text.${name}`);
  }

  private field(hook: Hook, fieldName: string): string | undefined {
    return hook.config?.find((field) => field.fieldName === fieldName)?.fieldValue;
  }

  private status(hook: Hook): ListBadge {
    return hook.isActive ? 'active' : 'inactive';
  }
}
