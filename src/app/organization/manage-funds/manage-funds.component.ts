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
import { ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { OrganizationService } from '../organization.service';

interface Fund extends ListItem {
  name: string;
  externalId?: string;
}

/**
 * Manage Funds component.
 */
@Component({
  selector: 'mifosx-manage-funds',
  templateUrl: './manage-funds.component.html',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    ListPageComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ManageFundsComponent implements AfterViewInit {
  private organizationService = inject(OrganizationService);
  private popoverService = inject(PopoverService);
  private router = inject(Router);
  protected configurationWizardService = inject(ConfigurationWizardService);

  private readonly list = viewChild.required(ListPageComponent);
  /** Step of the setup wizard about the Create button. */
  private readonly fundsStep = viewChild.required<TemplateRef<unknown>>('fundsStep');

  readonly config: ListPageConfig<Fund> = {
    title: 'labels.heading.Manage Funds',
    icon: 'sack-dollar',
    load: () => this.organizationService.getFunds(),
    create: { label: 'labels.buttons.Create Fund', permission: 'CREATE_FUND' },
    editPermission: 'UPDATE_FUND',
    columns: [
      { id: 'name', label: 'labels.inputs.name', value: (fund) => fund.name },
      { id: 'externalId', label: 'labels.inputs.External Id', value: (fund) => fund.externalId ?? '' }
    ],
    details: (fund) => [
      {
        title: 'labels.heading.Details',
        items: [{ label: 'labels.inputs.External Id', value: fund.externalId, copy: true }]
      }
    ]
  };

  ngAfterViewInit(): void {
    if (this.configurationWizardService.showManageFunds) {
      this.showPopover(this.fundsStep(), this.list().createButton(), 'bottom');
    }
  }

  /** Returns to the previous step of the setup wizard. */
  protected previousStep(): void {
    this.router.navigate(['/organization']);
  }

  /** Opens the next step of the setup wizard, which is about reports. */
  protected nextStep(): void {
    this.configurationWizardService.showManageFunds = false;
    this.configurationWizardService.showManageReports = true;
    this.router.navigate(['/system']);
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
