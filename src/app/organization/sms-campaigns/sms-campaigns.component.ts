/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

/** rxjs Imports */
import { map } from 'rxjs/operators';

/** Custom Imports */
import { ListPageComponent } from 'app/shared/list-page/list-page.component';
import { LIST_PAGE_FORMAT_PROVIDERS, ListPageFormat } from 'app/shared/list-page/list-page-format';
import { ListBadge, ListItem, ListPageConfig } from 'app/shared/list-page/list-page.model';
import { OrganizationService } from '../organization.service';

interface SmsCampaign extends ListItem {
  campaignName: string;
  campaignMessage?: string;
  campaignType?: { value: string };
  triggerType?: { value: string };
  campaignStatus?: { code: string; value: string };
  reportName?: string;
  smsCampaignTimeLine?: { submittedByUsername?: string; submittedOnDate?: string | number[] };
}

const ACTIVE = 'smsCampaignStatus.active';

const STATUSES: Record<string, { label: string; badge: ListBadge }> = {
  [ACTIVE]: { label: 'labels.inputs.Active', badge: 'active' },
  'smsCampaignStatus.pending': { label: 'labels.status.Pending', badge: 'pending' },
  'smsCampaignStatus.closed': { label: 'labels.status.Closed', badge: 'inactive' }
};

/**
 * SMS Campaigns component.
 */
@Component({
  selector: 'mifosx-sms-campaigns',
  template: '<mifosx-list-page [config]="config" />',
  imports: [ListPageComponent],
  providers: LIST_PAGE_FORMAT_PROVIDERS,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SmsCampaignsComponent {
  private organizationService = inject(OrganizationService);
  private format = inject(ListPageFormat);

  readonly config: ListPageConfig<SmsCampaign> = {
    title: 'labels.heading.SMS Campaigns',
    icon: 'comment-alt',
    load: () =>
      this.organizationService.getSmsCampaigns().pipe(map((page: { pageItems: SmsCampaign[] }) => page.pageItems)),
    create: { label: 'labels.buttons.Create SMS Campaign', permission: 'CREATE_SMSCAMPAIGN' },
    editPermission: 'UPDATE_SMSCAMPAIGN',
    canEdit: (campaign) => campaign.campaignStatus?.code !== ACTIVE,
    columns: [
      { id: 'campaignName', label: 'labels.inputs.name', value: (campaign) => campaign.campaignName },
      {
        id: 'campaignMessage',
        label: 'labels.inputs.Template Message',
        value: (campaign) => campaign.campaignMessage ?? '',
        hideWithDetails: true
      },
      {
        id: 'campaignType',
        label: 'labels.inputs.Campaign Type',
        value: (campaign) => campaign.campaignType?.value ?? '',
        hideWithDetails: true
      },
      {
        id: 'triggerType',
        label: 'labels.inputs.Trigger Type',
        value: (campaign) => campaign.triggerType?.value ?? ''
      },
      {
        id: 'status',
        label: 'labels.inputs.Status',
        value: (campaign) => this.statusName(campaign.campaignStatus?.code) || (campaign.campaignStatus?.value ?? ''),
        badge: (campaign) => STATUSES[campaign.campaignStatus?.code ?? '']?.badge ?? 'inactive'
      },
      {
        id: 'createdBy',
        label: 'labels.inputs.Created By',
        value: (campaign) => campaign.smsCampaignTimeLine?.submittedByUsername ?? '',
        hideWithDetails: true
      }
    ],
    filters: [
      {
        id: 'triggerType',
        label: 'labels.inputs.Trigger Type',
        kind: 'select',
        value: (campaign) => campaign.triggerType?.value ?? ''
      },
      {
        id: 'status',
        label: 'labels.inputs.Status',
        kind: 'chips',
        value: (campaign) => campaign.campaignStatus?.code ?? '',
        optionLabel: (code) => this.statusName(code),
        options: Object.keys(STATUSES)
      }
    ],
    details: (campaign) => [
      {
        title: 'labels.heading.Details',
        items: [
          { label: 'labels.inputs.Template Message', value: campaign.campaignMessage },
          { label: 'labels.inputs.Campaign Type', value: campaign.campaignType?.value },
          { label: 'labels.inputs.Trigger Type', value: campaign.triggerType?.value },
          { label: 'labels.inputs.Report Name', value: campaign.reportName },
          { label: 'labels.inputs.Created By', value: campaign.smsCampaignTimeLine?.submittedByUsername },
          {
            label: 'labels.inputs.Submitted on',
            value: this.format.date(campaign.smsCampaignTimeLine?.submittedOnDate)
          }
        ]
      }
    ]
  };

  private statusName(code: string | undefined): string {
    const label = STATUSES[code ?? '']?.label;
    return label ? this.format.translate(label) : '';
  }
}
