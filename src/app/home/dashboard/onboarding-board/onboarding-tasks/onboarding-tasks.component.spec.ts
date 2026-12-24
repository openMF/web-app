/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { RouterTestingModule } from '@angular/router/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { TasksService } from 'app/tasks/tasks.service';
import { OnboardingTasksComponent } from './onboarding-tasks.component';
import { environment } from 'environments/environment';

describe('OnboardingTasksComponent', () => {
  let fixture: ComponentFixture<OnboardingTasksComponent>;
  let component: OnboardingTasksComponent;
  let tasksService: {
    getGroupedClientsData: jest.Mock;
    getAllLoansToBeApproved: jest.Mock;
    getAllSavingsToBeApproved: jest.Mock;
  };
  let permissions: string[];
  const rbacEnabled = environment.productionModeEnableRBAC;

  beforeEach(async () => {
    tasksService = {
      getGroupedClientsData: jest.fn(),
      getAllLoansToBeApproved: jest.fn(),
      getAllSavingsToBeApproved: jest.fn()
    };
    permissions = ['ALL_FUNCTIONS'];

    await TestBed.configureTestingModule({
      imports: [
        OnboardingTasksComponent,
        RouterTestingModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: TasksService, useValue: tasksService },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions }) }
        }
      ]
    }).compileComponents();
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  function createComponent(): void {
    fixture = TestBed.createComponent(OnboardingTasksComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows loading and renders authorized client activation', () => {
    const clients = new Subject<any>();
    tasksService.getGroupedClientsData.mockReturnValue(clients);
    tasksService.getAllSavingsToBeApproved.mockReturnValue(of({ pageItems: [] }));

    createComponent();
    expect(fixture.nativeElement.querySelector('mat-spinner')).toBeTruthy();

    clients.next({
      pageItems: [
        {
          id: 7,
          displayName: 'Amina Yusuf',
          accountNo: '000007',
          officeName: 'Head Office',
          status: { value: 'Pending' },
          timeline: { submittedOnDate: [
              2026,
              9,
              9
            ] }
        }
      ]
    });
    clients.complete();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Amina Yusuf');
    expect(fixture.nativeElement.textContent).toContain('000007');
    expect(fixture.nativeElement.querySelector('.mat-column-aging')).toBeNull();
    expect(fixture.nativeElement.querySelector('a').getAttribute('href')).toContain('/clients/7/general');
  });

  it('filters and reloads group savings with nullable client names', () => {
    tasksService.getGroupedClientsData.mockReturnValue(of({ pageItems: [] }));
    tasksService.getAllSavingsToBeApproved.mockReturnValue(
      of({
        pageItems: [
          {
            id: 12,
            status: { id: 100 },
            clientName: null,
            groupId: 4,
            groupName: 'Savings group',
            accountNo: 'S-12',
            officeName: 'North'
          }
        ]
      })
    );
    createComponent();
    component.searchControl.setValue('group');
    expect(component.filteredTasks).toHaveLength(1);
    component.loadTasks();
    expect(component.loading).toBe(false);
    expect(component.filteredTasks).toHaveLength(1);
    fixture.detectChanges();
    const links = Array.from(fixture.nativeElement.querySelectorAll('a')).map((link: HTMLAnchorElement) =>
      link.getAttribute('href')
    );
    expect(links).toEqual([
      '/groups/4/savings-accounts/12'
    ]);
    component.searchControl.setValue('S-12');
    expect(component.filteredTasks).toHaveLength(1);
  });

  it('retains client ownership when both client and group IDs are present', () => {
    tasksService.getGroupedClientsData.mockReturnValue(of({ pageItems: [] }));
    tasksService.getAllSavingsToBeApproved.mockReturnValue(
      of({
        pageItems: [
          {
            id: 12,
            status: { id: 200 },
            clientId: 2,
            clientName: 'Client',
            groupId: 4,
            accountNo: 'S-12',
            officeName: 'North'
          }
        ]
      })
    );
    createComponent();
    expect(component.tasks.map((task) => task.route)).toEqual([
      [
        '/clients',
        2,
        'savings-accounts',
        12
      ]
    ]);
  });

  it('keeps ownerless records searchable without generating invalid routes', () => {
    tasksService.getGroupedClientsData.mockReturnValue(of({ pageItems: [] }));
    tasksService.getAllSavingsToBeApproved.mockReturnValue(
      of({ pageItems: [
          { id: 12, status: { id: 100 }, clientName: null, groupId: 0, accountNo: 'S-12', officeName: null }
        ] })
    );
    createComponent();
    component.searchControl.setValue('S-12');
    expect(component.filteredTasks).toHaveLength(1);
    expect(component.filteredTasks[0].customer).toBe('');
    expect(component.tasks.every((task) => task.route === null)).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('a')).toHaveLength(0);
  });

  it('excludes active and closed savings accounts from pending tasks', () => {
    tasksService.getGroupedClientsData.mockReturnValue(of({ pageItems: [] }));
    tasksService.getAllSavingsToBeApproved.mockReturnValue(
      of({
        pageItems: [
          {
            id: 4,
            clientId: 2,
            clientName: 'Approved Savings',
            accountNo: 'S-1',
            officeName: 'HQ',
            status: { id: 200 }
          },
          { id: 5, clientId: 2, clientName: 'Active Savings', accountNo: 'S-2', officeName: 'HQ', status: { id: 300 } },
          { id: 6, clientId: 2, clientName: 'Closed Savings', accountNo: 'S-3', officeName: 'HQ', status: { id: 600 } }
        ]
      })
    );
    createComponent();
    expect(component.tasks.map((task) => task.reference)).toEqual([
      'S-1'
    ]);
  });

  it('shows the empty state', () => {
    tasksService.getGroupedClientsData.mockReturnValue(of({ pageItems: [] }));
    tasksService.getAllSavingsToBeApproved.mockReturnValue(of({ pageItems: [] }));

    createComponent();

    expect(fixture.nativeElement.textContent).toContain('labels.text.No data found');
  });

  it('shows an error and retries loading', () => {
    tasksService.getGroupedClientsData.mockReturnValue(throwError(() => new Error('network')));
    tasksService.getAllSavingsToBeApproved.mockReturnValue(of({ pageItems: [] }));

    createComponent();
    expect(fixture.nativeElement.getAttribute('role')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();

    tasksService.getGroupedClientsData.mockReturnValue(of({ pageItems: [] }));
    fixture.nativeElement.querySelector('button').click();

    expect(tasksService.getGroupedClientsData).toHaveBeenCalledTimes(2);
  });

  it('filters tasks by customer or account data', () => {
    tasksService.getGroupedClientsData.mockReturnValue(
      of({
        pageItems: [
          { id: 1, displayName: 'Amina', accountNo: '100', officeName: 'North', status: { value: 'Pending' } },
          { id: 2, displayName: 'Benoit', accountNo: '200', officeName: 'South', status: { value: 'Pending' } }
        ]
      })
    );
    tasksService.getAllSavingsToBeApproved.mockReturnValue(of({ pageItems: [] }));

    createComponent();
    component.searchControl.setValue('200');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('Amina');
    expect(fixture.nativeElement.textContent).toContain('Benoit');
  });

  it('excludes active savings accounts even when the source includes them', () => {
    tasksService.getGroupedClientsData.mockReturnValue(of({ pageItems: [] }));
    tasksService.getAllSavingsToBeApproved.mockReturnValue(
      of({
        pageItems: [
          { id: 11, clientId: 2, accountNo: 'S-11', status: { id: 300 } },
          { id: 12, clientId: 2, accountNo: 'S-12', status: { id: 200 } }
        ]
      })
    );
    createComponent();
    expect(component.tasks.map((task) => task.reference)).toEqual(['S-12']);
    expect(tasksService.getAllLoansToBeApproved).not.toHaveBeenCalled();
  });

  it('only requests task types the user has permission to read', () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_CLIENT'];
    tasksService.getGroupedClientsData.mockReturnValue(of({ pageItems: [] }));

    createComponent();

    expect(tasksService.getGroupedClientsData).toHaveBeenCalled();
    expect(tasksService.getAllLoansToBeApproved).not.toHaveBeenCalled();
    expect(tasksService.getAllSavingsToBeApproved).not.toHaveBeenCalled();
  });

  it('keeps the existing client route available without enrollment permission', () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_CLIENT'];
    tasksService.getGroupedClientsData.mockReturnValue(
      of({ pageItems: [
          { id: 7, displayName: 'Amina Yusuf', accountNo: '000007', officeName: 'North', status: { id: 100 } }
        ] })
    );
    createComponent();
    const links = fixture.nativeElement.querySelectorAll('td a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('/clients/7/general');
  });

  it('shows an empty board without making requests when no task type is permitted', () => {
    environment.productionModeEnableRBAC = true;
    permissions = [];

    createComponent();

    expect(component.loading).toBe(false);
    expect(tasksService.getGroupedClientsData).not.toHaveBeenCalled();
    expect(tasksService.getAllLoansToBeApproved).not.toHaveBeenCalled();
    expect(tasksService.getAllSavingsToBeApproved).not.toHaveBeenCalled();
  });

  it('renders pending clients immediately while savings are still loading', () => {
    const savings$ = new Subject<any>();
    tasksService.getGroupedClientsData.mockReturnValue(
      of({
        pageItems: [
          { id: 7, displayName: 'Amina Yusuf', accountNo: '000007', officeName: 'North', status: { id: 100 } }
        ]
      })
    );
    tasksService.getAllSavingsToBeApproved.mockReturnValue(savings$);

    createComponent();

    expect(component.loading).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Amina Yusuf');
    expect(fixture.nativeElement.querySelector('mat-spinner')).toBeNull();
  });

  it('retains loaded pending clients and shows retry when savings fail to load', () => {
    tasksService.getGroupedClientsData.mockReturnValue(
      of({
        pageItems: [
          { id: 7, displayName: 'Amina Yusuf', accountNo: '000007', officeName: 'North', status: { id: 100 } }
        ]
      })
    );
    tasksService.getAllSavingsToBeApproved.mockReturnValue(throwError(() => new Error('Network error')));

    createComponent();

    expect(component.loading).toBe(false);
    expect(component.loadError).toBe(false);
    expect(component.partialLoadError).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('Amina Yusuf');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();

    component.searchControl.setValue('nonexistent');
    fixture.detectChanges();
    expect(component.filteredTasks).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('[role="alert"]')).toBeTruthy();
  });
});
