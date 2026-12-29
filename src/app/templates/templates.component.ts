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
import { ListPageConfig } from 'app/shared/list-page/list-page.model';
import { Template } from './template.model';
import { TemplatesService } from './templates.service';

/**
 * Templates component.
 */
@Component({
  selector: 'mifosx-templates',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TemplatesComponent {
  private templatesService = inject(TemplatesService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<Template> = {
    title: 'labels.text.Templates',
    icon: 'file-alt',
    load: () => this.templatesService.getTemplates(),
    create: { label: 'labels.buttons.Create Template', permission: 'CREATE_TEMPLATE' },
    editPermission: 'UPDATE_TEMPLATE',
    columns: [
      { id: 'name', label: 'labels.inputs.name', value: (template) => template.name },
      { id: 'entity', label: 'labels.inputs.Entity', value: (template) => this.format.catalog(template.entity) },
      { id: 'type', label: 'labels.inputs.Type', value: (template) => template.type }
    ],
    filters: [
      {
        id: 'entity',
        label: 'labels.inputs.Entity',
        kind: 'select',
        value: (template) => template.entity,
        optionLabel: (entity) => this.format.catalog(entity)
      },
      { id: 'type', label: 'labels.inputs.Type', kind: 'select', value: (template) => template.type }
    ],
    details: (template) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Entity', value: this.format.catalog(template.entity) },
          { label: 'labels.inputs.Type', value: template.type }
        ]
      }
    ]
  };
}
