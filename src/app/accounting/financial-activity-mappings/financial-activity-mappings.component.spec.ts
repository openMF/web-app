/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { IconsModule } from 'app/shared/icons.module';
import { environment } from '../../../environments/environment';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import {
  FinancialActivityMapping,
  FinancialActivityTemplate,
  filterSections,
  linkPath,
  toSections
} from './financial-activity-map';
import { FinancialActivityMappingsComponent, STACKED_LAYOUT_QUERY } from './financial-activity-mappings.component';

const activity = (id: number, name: string, mappedGLAccountType: string) => ({ id, name, mappedGLAccountType });
const assetTransfer = activity(100, 'assetTransfer', 'ASSET');
const mainVault = activity(101, 'cashAtMainVault', 'ASSET');
const fundSource = activity(103, 'fundSource', 'ASSET');
const liabilityTransfer = activity(200, 'liabilityTransfer', 'LIABILITY');
const contra = activity(300, 'openingBalancesTransferContra', 'EQUITY');

const cash = { id: 1, name: 'Cash', glCode: '10001' };
const equity = { id: 2, name: 'Share equity', glCode: '30001' };

const TEMPLATE: FinancialActivityTemplate = {
  financialActivityOptions: [
    contra,
    assetTransfer,
    liabilityTransfer,
    fundSource,
    mainVault
  ],
  glAccountOptions: {
    assetAccountOptions: [{ ...cash, description: 'Cash of the branch', manualEntriesAllowed: true }]
  }
};

const MAPPINGS: FinancialActivityMapping[] = [
  { id: 11, financialActivityData: contra, glAccountData: equity },
  { id: 16, financialActivityData: fundSource, glAccountData: cash },
  { id: 18, financialActivityData: assetTransfer, glAccountData: cash }
];

describe('financial activity map', () => {
  it('lists every activity by account type, with the ones of the same account together', () => {
    const summary = toSections(MAPPINGS, TEMPLATE).map(({ type, groups }) => [
      type,
      groups.map((group) => [
        group.account?.glCode ?? null,
        group.activities.map((item) => item.activity.id)
      ])
    ]);

    expect(summary).toEqual([
      [
        'ASSET',
        [
          [
            '10001',
            [
              100,
              103
            ]
          ],
          [
            null,
            [101]
          ]
        ]
      ],
      [
        'LIABILITY',
        [
          [
            null,
            [200]
          ]
        ]
      ],
      [
        'EQUITY',
        [
          [
            '30001',
            [300]
          ]
        ]
      ]
    ]);
  });

  it('keeps the mapped activities when the template has none', () => {
    const ids = toSections(MAPPINGS, {}).flatMap(({ groups }) =>
      groups.flatMap((group) => group.activities.map((item) => item.activity.id))
    );

    expect(ids).toEqual([
      100,
      103,
      300
    ]);
  });

  it('leaves out the account types that the filter empties', () => {
    const sections = toSections(MAPPINGS, TEMPLATE);

    expect(filterSections(sections, 'MAPPED').map(({ type }) => type)).toEqual([
      'ASSET',
      'EQUITY'
    ]);
    expect(filterSections(sections, 'UNMAPPED').map(({ type }) => type)).toEqual([
      'ASSET',
      'LIABILITY'
    ]);
  });

  it('draws the lines of a group to the same point', () => {
    expect(linkPath(0, 2)).toBe('M 0 36 C 48 36 48 72 96 72');
    expect(linkPath(1, 2)).toBe('M 0 108 C 48 108 48 72 96 72');
  });
});

describe('FinancialActivityMappingsComponent', () => {
  const rbacEnabled = environment.productionModeEnableRBAC;
  let permissions: string[];
  let component: FinancialActivityMappingsComponent;
  let harness: RouterTestingHarness;
  let wizard: Record<string, any>;
  let open: ReturnType<typeof jest.fn>;
  let stacked: boolean;

  const create = async (mappings: FinancialActivityMapping[] | null = MAPPINGS, template = TEMPLATE) => {
    await TestBed.configureTestingModule({
      imports: [
        FinancialActivityMappingsComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([
          {
            path: 'mappings',
            component: FinancialActivityMappingsComponent,
            data: { financialActivityAccounts: mappings, financialActivityAccountsTemplate: template }
          },
          { path: '**', children: [] }
        ]),
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: ConfigurationWizardService, useValue: wizard },
        { provide: PopoverService, useValue: { open } },
        {
          provide: BreakpointObserver,
          useValue: { isMatched: (query: string) => stacked && query === STACKED_LAYOUT_QUERY }
        }
      ]
    }).compileComponents();
    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/mappings', FinancialActivityMappingsComponent);
    harness.detectChanges();
  };

  const page = () => harness.routeNativeElement as HTMLElement;
  const all = <T extends HTMLElement>(selector: string) => Array.from(page().querySelectorAll<T>(selector));
  const panel = () => page().querySelector<HTMLElement>('.activities-detail');

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    permissions = ['ALL_FUNCTIONS'];
    wizard = {};
    open = jest.fn();
    stacked = false;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
    jest.useRealTimers();
  });

  it('shows how many activities are mapped, and one line for each activity', async () => {
    await create();

    expect(page().querySelector('.activities-summary-count').textContent).toContain('3 / 5');
    expect(all('.activities-links path')).toHaveLength(5);
    expect(all('.activities-account')).toHaveLength(2);
  });

  it('links each activity without an account to the form for it', async () => {
    await create();

    expect(all<HTMLAnchorElement>('.activities-missing a').map((link) => link.getAttribute('href'))).toEqual([
      '/mappings/create?financialActivityId=101',
      '/mappings/create?financialActivityId=200'
    ]);
  });

  it('offers to define and edit mappings only to users who can', async () => {
    permissions = ['READ_FINANCIALACTIVITYACCOUNT'];
    await create();
    component.toggleDetails(100);
    harness.detectChanges();

    expect(all('.activities-missing')).toHaveLength(2);
    expect(all('.activities-missing a')).toHaveLength(0);
    expect(all('.activities-summary button')).toHaveLength(0);
    expect(all('.activities-detail-actions button')).toHaveLength(1);
  });

  it('shows the account of the selected activity, and hides it on a second click', async () => {
    await create();
    const [button] = all<HTMLButtonElement>('.activities-activity');

    button.click();
    harness.detectChanges();
    expect(panel().textContent).toContain('10001');
    expect(panel().textContent).toContain('Cash of the branch');
    expect(all('.activities-link-selected')).toHaveLength(1);

    button.click();
    harness.detectChanges();
    expect(panel()).toBeNull();
  });

  it('moves the focus back to the activity when the panel is closed', async () => {
    await create();
    const button = all<HTMLButtonElement>('.activities-activity')[1];
    button.click();
    harness.detectChanges();

    panel().querySelector<HTMLButtonElement>('header button').click();
    harness.detectChanges();

    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('shows only the activities without an account, and closes the panel of a hidden one', async () => {
    await create();
    component.toggleDetails(100);
    component.filterControl.setValue('UNMAPPED');
    harness.detectChanges();

    expect(all('.activities-missing')).toHaveLength(2);
    expect(all('.activities-account')).toHaveLength(0);
    expect(panel()).toBeNull();
  });

  it('selects All again when the selected filter is clicked', async () => {
    await create();
    const chips = all<HTMLButtonElement>('mat-chip-option button');
    const selected = () => all('.mat-mdc-chip-selected').map((chip) => chip.textContent);

    chips[1].click();
    harness.detectChanges();
    expect(component.filterControl.value).toBe('MAPPED');

    chips[1].click();
    harness.detectChanges();
    expect(component.filterControl.value).toBe('ALL');
    expect(selected()).toHaveLength(1);
    expect(selected()[0]).toContain('labels.buttons.All');
    expect(all('.activities-links path')).toHaveLength(5);
  });

  describe('bringing the details panel into view', () => {
    let scrollIntoView: jest.Mock;

    beforeEach(() => {
      scrollIntoView = jest.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
    });

    afterEach(() => {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    });

    it('scrolls to the panel where it is below the map, but not when it closes', async () => {
      stacked = true;
      await create();
      const [button] = all<HTMLButtonElement>('.activities-activity');

      button.click();
      harness.detectChanges();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView.mock.contexts[0]).toBe(panel());

      button.click();
      harness.detectChanges();
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it('does not scroll where the panel is beside the map', async () => {
      await create();
      all<HTMLButtonElement>('.activities-activity')[0].click();
      harness.detectChanges();

      expect(panel()).not.toBeNull();
      expect(scrollIntoView).not.toHaveBeenCalled();
    });
  });

  it('says so when no activity matches the filter, or when there are none', async () => {
    await create(MAPPINGS, {});
    component.filterControl.setValue('UNMAPPED');
    harness.detectChanges();
    expect(page().querySelector('.activities-message').textContent).toContain('No records match the selected filter');

    TestBed.resetTestingModule();
    await create(null, {});
    expect(page().querySelector('.activities-message').textContent).toContain('No data found');
  });

  it('opens the popover of the configuration wizard on the map', async () => {
    jest.useFakeTimers({ doNotFake: [
        'nextTick',
        'queueMicrotask'
      ] });
    wizard['showAccountsLinkedList'] = true;
    await create();
    jest.advanceTimersByTime(500);

    expect(open).toHaveBeenCalledWith(
      component.templateActivitiesMap,
      component.activitiesMap.nativeElement,
      'top',
      true,
      {}
    );
  });
});
