/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { of } from 'rxjs';
import { createListPage } from 'app/shared/list-page/list-page-testing';
import { OrganizationService } from '../organization.service';
import { SmsCampaignsComponent } from './sms-campaigns.component';

const campaign = (id: number, campaignName: string, status: string) => ({
  id,
  campaignName,
  campaignMessage: 'Hello',
  campaignType: { value: 'SMS' },
  triggerType: { value: 'Direct' },
  campaignStatus: { code: `smsCampaignStatus.${status}`, value: status },
  smsCampaignTimeLine: { submittedByUsername: 'mifos', submittedOnDate: [
      2026,
      3,
      9
    ] }
});

const CAMPAIGNS = [
  campaign(1, 'Welcome', 'active'),
  campaign(2, 'Reminder', 'pending'),
  campaign(3, 'Old', 'closed')
];

describe('SmsCampaignsComponent', () => {
  const create = () =>
    createListPage(SmsCampaignsComponent, [
      { provide: OrganizationService, useValue: { getSmsCampaigns: () => of({ pageItems: CAMPAIGNS }) } }
    ]);

  it('shows the campaigns with their translated status', () => {
    expect(create().rows()).toEqual([
      [
        'Welcome',
        'Hello',
        'SMS',
        'Direct',
        'labels.inputs.Active',
        'mifos'
      ],
      [
        'Reminder',
        'Hello',
        'SMS',
        'Direct',
        'labels.status.Pending',
        'mifos'
      ],
      [
        'Old',
        'Hello',
        'SMS',
        'Direct',
        'labels.status.Closed',
        'mifos'
      ]
    ]);
  });

  it('does not offer to edit an active campaign', () => {
    const page = create();
    expect(page.button('labels.buttons.Edit Welcome')).toBeUndefined();
    expect(page.button('labels.buttons.Edit Reminder')).toBeDefined();
  });

  it('shows when a campaign was submitted', () => {
    const page = create();
    page.select('Old');
    expect(page.details()).toContain('labels.inputs.Submitted on: 09 March 2026');
  });
});
