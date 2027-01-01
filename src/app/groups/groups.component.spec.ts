/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Location } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faPlus } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PageLoaderComponent } from 'app/shared/page-loader/page-loader.component';
import { GroupsComponent } from './groups.component';
import { GroupsService } from './groups.service';
import { SettingsService } from 'app/settings/settings.service';

describe('GroupsComponent', () => {
  let fixture: ComponentFixture<GroupsComponent>;
  let userId: number;
  let pageItems: any[];
  const getGroups = jest.fn((..._args: any[]) => of({ pageItems, totalFilteredRecords: 120 }));
  const byName = (value: string) => [{ type: 'name', value }];

  const openList = () => {
    fixture?.destroy();
    getGroups.mockClear();
    fixture = TestBed.createComponent(GroupsComponent);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    fixture = undefined;
    userId = 1;
    pageItems = [{ id: 1, name: 'Savings group' }];
    await TestBed.configureTestingModule({
      imports: [
        GroupsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: GroupsService, useValue: { getGroups } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ userId, permissions: ['ALL_FUNCTIONS'] }) }
        },
        { provide: SettingsService, useValue: { server: 'https://localhost:8443', tenantIdentifier: 'default' } },
        provideRouter([])
      ]
    })
      .overrideComponent(PageLoaderComponent, { set: { template: '' } })
      .compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faPlus);
    openList();
  });

  it('shows the same search, page and closed groups when the list opens again from the same history entry', () => {
    fixture.componentInstance.toggleShowClosed();
    fixture.componentInstance.search('savings');
    fixture.componentInstance.goToPage(1);
    openList();

    expect(getGroups).toHaveBeenCalledTimes(1);
    expect(getGroups).toHaveBeenCalledWith(byName('savings'), '', '', 50, 50);
    expect(fixture.componentInstance.showClosedGroups).toBe(true);
    expect(fixture.nativeElement.querySelector('.search input').value).toBe('savings');
  });

  it('shows the page size in use', () => {
    fixture.componentInstance.onPageSizeChange(100);
    openList();

    expect(fixture.nativeElement.querySelector('.page-size select').value).toBe('100');
  });

  it('opens the first page when the saved page has no groups left', () => {
    fixture.componentInstance.goToPage(1);
    getGroups.mockReturnValueOnce(of({ pageItems: [], totalFilteredRecords: 50 }));
    openList();

    expect(getGroups.mock.calls.map((call) => call[3])).toEqual([
      50,
      0
    ]);
    expect(fixture.nativeElement.querySelector('.pager')).not.toBeNull();
  });

  it('opens the full list when the history entry was saved by another user', () => {
    fixture.componentInstance.search('savings');
    userId = 2;
    openList();

    expect(getGroups).toHaveBeenCalledWith(byName(''), '', '', 0, 50);
    expect(fixture.nativeElement.querySelector('.search input').value).toBe('');
  });

  it('opens the full list from a new history entry', () => {
    fixture.componentInstance.search('savings');
    TestBed.inject(Location).go('/groups');
    openList();

    expect(getGroups).toHaveBeenCalledWith(byName(''), '', '', 0, 50);
  });
});
