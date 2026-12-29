/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  TemplateRef,
  inject,
  viewChild
} from '@angular/core';
import { Router } from '@angular/router';

/** Custom Imports */
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';
import { PopoverService } from 'app/configuration-wizard/popover/popover.service';
import { ListPageComponent } from 'app/shared/list-page/list-page.component';
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat, dateTime } from 'app/shared/list-page/list-page-format';
import { ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AccountingService } from '../accounting.service';

interface Closure extends ListItem {
  officeName?: string;
  closingDate: string | number[];
  comments?: string;
  createdByUsername?: string;
  createdDate?: string | number[];
  lastUpdatedByUsername?: string;
  lastUpdatedDate?: string | number[];
}

/**
 * Closing entries component.
 */
@Component({
  selector: 'mifosx-closing-entries',
  templateUrl: './closing-entries.component.html',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    ListPageComponent
  ],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClosingEntriesComponent implements AfterViewInit {
  private accountingService = inject(AccountingService);
  private format = inject(ListPageFormat);
  private popoverService = inject(PopoverService);
  private router = inject(Router);
  protected configurationWizardService = inject(ConfigurationWizardService);

  protected readonly list = viewChild.required(ListPageComponent);
  /** Steps of the setup wizard about the Create button and the table. */
  private readonly createStep = viewChild.required<TemplateRef<unknown>>('createStep');
  private readonly tableStep = viewChild.required<TemplateRef<unknown>>('tableStep');

  readonly config: ListPageConfig<Closure> = {
    title: 'labels.heading.Closing Entries',
    icon: 'calendar-check',
    load: () => this.accountingService.getAccountingClosures(),
    create: { label: 'labels.buttons.Create Closure', permission: 'CREATE_GLCLOSURE' },
    editPermission: 'UPDATE_GLCLOSURE',
    viewLink: (closure) => ({
      path: [
        'view',
        closure.id
      ]
    }),
    columns: [
      { id: 'officeName', label: 'labels.inputs.Office', value: (closure) => closure.officeName ?? '' },
      {
        id: 'closingDate',
        label: 'labels.inputs.Closure Date',
        value: (closure) => this.format.date(closure.closingDate),
        sortBy: (closure) => dateTime(closure.closingDate)
      },
      {
        id: 'comments',
        label: 'labels.inputs.Comments',
        value: (closure) => closure.comments ?? '',
        hideWithDetails: true
      },
      {
        id: 'createdByUsername',
        label: 'labels.inputs.Created By',
        value: (closure) => closure.createdByUsername ?? ''
      }
    ],
    filters: [
      { id: 'officeName', label: 'labels.inputs.Office', kind: 'select', value: (closure) => closure.officeName ?? '' }
    ],
    details: (closure) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Closure Date', value: this.format.date(closure.closingDate) },
          { label: 'labels.inputs.Comments', value: closure.comments },
          { label: 'labels.inputs.Created By', value: closure.createdByUsername },
          { label: 'labels.inputs.Closure Creation Date', value: this.format.date(closure.createdDate) },
          { label: 'labels.inputs.Updated By', value: closure.lastUpdatedByUsername },
          { label: 'labels.inputs.Updated on', value: this.format.date(closure.lastUpdatedDate) }
        ]
      }
    ]
  };

  ngAfterViewInit(): void {
    if (this.configurationWizardService.showClosingEntriesPage) {
      this.showPopover(this.createStep(), this.list().createButton(), 'bottom');
    }
    if (this.configurationWizardService.showClosingEntriesList) {
      this.showPopover(this.tableStep(), this.list().table(), 'top');
    }
  }

  /** Opens the next step of the setup wizard, which is about journal entries. */
  protected nextStep(): void {
    this.leaveWizardStep();
    this.configurationWizardService.showCreateJournalEntries = true;
    this.router.navigate(['/accounting']);
  }

  /** Returns to the previous step of the setup wizard. */
  protected previousStep(): void {
    this.leaveWizardStep();
    this.configurationWizardService.showClosingEntries = true;
    this.router.navigate(['/accounting']);
  }

  private leaveWizardStep(): void {
    this.configurationWizardService.showClosingEntriesPage = false;
    this.configurationWizardService.showClosingEntriesList = false;
  }

  /**
   * Shows a step of the setup wizard.
   * @param template Content of the step.
   * @param target Part of the page it points at.
   * @param position Side of the target to show it on.
   */
  protected showPopover(template: TemplateRef<unknown>, target: ElementRef<HTMLElement>, position: string): void {
    setTimeout(() => this.popoverService.open(template, target.nativeElement, position, true, {}), 200);
  }
}
