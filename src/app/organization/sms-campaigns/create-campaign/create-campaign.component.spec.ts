/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { CreateCampaignComponent } from './create-campaign.component';

describe('CreateCampaignComponent', () => {
  /** A business date behind the computer clock, as on a tenant whose close of business has not run yet. */
  const businessDate = new Date(2026, 9, 15);

  it('submits the campaign on the business date instead of the computer date', () => {
    const createSmsCampaign = jest.fn().mockReturnValue(of({ resourceId: 7 }));
    const formatDate = jest.fn((date: Date) => date);
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ smsCampaignTemplate: {} }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: OrganizationService, useValue: { createSmsCampaign } },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateCampaignComponent());
    component.smsCampaignStep = { smsCampaignFormGroupValue: { triggerType: 1 } } as any;
    component.campaignMessageStep = { campaignMessage: { message: 'Hello' } } as any;

    component.submit();

    expect(formatDate).toHaveBeenCalledWith(businessDate, 'dd MMMM yyyy');
    expect(createSmsCampaign).toHaveBeenCalledWith(expect.objectContaining({ submittedOnDate: businessDate }));
  });
});
