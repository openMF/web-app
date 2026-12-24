/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { GroupsService } from '../../groups.service';
import { GeneralTabComponent } from './general-tab.component';

describe('GeneralTabComponent - JLG loan application', () => {
  let component: GeneralTabComponent;
  let router: { navigate: jest.Mock };
  let route: any;

  const setUp = (groupActive: boolean) => {
    router = { navigate: jest.fn() };
    route = {
      data: of({
        groupAccountsData: { loanAccounts: [], savingsAccounts: [] },
        groupSummary: [{}],
        glimData: [],
        gsimData: []
      }),
      parent: { data: of({ groupViewData: { id: 2, active: groupActive, clientMembers: [] } }) }
    };
    TestBed.configureTestingModule({
      imports: [GeneralTabComponent],
      providers: [
        { provide: ActivatedRoute, useValue: route },
        { provide: Router, useValue: router },
        { provide: GroupsService, useValue: {} }
      ]
    }).overrideTemplate(GeneralTabComponent, '');
    component = TestBed.createComponent(GeneralTabComponent).componentInstance;
  };

  it('allows an application for an active member of an active group', () => {
    setUp(true);
    expect(component.canApplyForJlgLoan({ id: 1, active: true })).toBe(true);
  });

  it('blocks it for a member who is not active yet', () => {
    setUp(true);
    expect(component.canApplyForJlgLoan({ id: 1, active: false })).toBe(false);
  });

  it('blocks it while the group is not active', () => {
    setUp(false);
    expect(component.canApplyForJlgLoan({ id: 1, active: true })).toBe(false);
  });

  it('opens the loan application for the member without opening the client page', () => {
    setUp(true);
    const event = { stopPropagation: jest.fn() } as unknown as MouseEvent;

    component.applyForJlgLoan({ id: 7, active: true }, event);

    expect(event.stopPropagation).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '../loans-accounts',
        'create'
      ],
      { relativeTo: route, queryParams: { clientId: 7 } }
    );
  });
});
