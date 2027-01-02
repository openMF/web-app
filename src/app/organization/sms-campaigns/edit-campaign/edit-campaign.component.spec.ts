/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { of } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditCampaignComponent } from './edit-campaign.component';

describe('EditCampaignComponent', () => {
  let component: EditCampaignComponent;
  let updateSmsCampaign: ReturnType<typeof jest.fn>;
  let navigate: ReturnType<typeof jest.fn>;
  let routeData: { smsCampaign: any; smsCampaignTemplate: any };

  const buildComponent = (paramValue: unknown) => {
    routeData = {
      smsCampaign: {
        id: 42,
        campaignName: 'Test Campaign',
        isNotification: false,
        triggerType: { id: 1 },
        providerId: 0,
        runReportId: 5,
        paramValue
      },
      smsCampaignTemplate: {}
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [EditCampaignComponent],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of(routeData) } },
        { provide: Router, useValue: { navigate } },
        { provide: Dates, useValue: { formatDate: jest.fn(), parseDate: jest.fn() } },
        { provide: OrganizationService, useValue: { updateSmsCampaign } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } }
      ]
    }).overrideComponent(EditCampaignComponent, {
      set: { imports: [], template: '' }
    });

    const fixture = TestBed.createComponent(EditCampaignComponent);
    component = fixture.componentInstance;
    component.campaignMessageStep = { campaignMessage: { message: 'Hello' } } as any;
  };

  beforeEach(() => {
    updateSmsCampaign = jest.fn(() => of({ resourceId: 42 }));
    navigate = jest.fn();
  });

  it('parses a valid JSON paramValue string on submit', () => {
    buildComponent('{"officeId":"7","reportName":"Active Clients"}');

    component.submit();

    expect(updateSmsCampaign).toHaveBeenCalledWith(
      expect.objectContaining({ paramValue: { officeId: '7', reportName: 'Active Clients' } }),
      42
    );
    expect(navigate).toHaveBeenCalled();
  });

  it('passes through a plain object paramValue on submit', () => {
    buildComponent({ officeId: '3' });

    component.submit();

    expect(updateSmsCampaign).toHaveBeenCalledWith(expect.objectContaining({ paramValue: { officeId: '3' } }), 42);
  });

  it.each([
    undefined,
    '',
    '   ',
    '{invalid',
    '[1,2]',
    '"text"',
    'null'
  ])('defaults paramValue to {} without throwing for %p', (badValue) => {
    buildComponent(badValue);

    expect(() => component.submit()).not.toThrow();
    expect(updateSmsCampaign).toHaveBeenCalledWith(expect.objectContaining({ paramValue: {} }), 42);
  });
});
