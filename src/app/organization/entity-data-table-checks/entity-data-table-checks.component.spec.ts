/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { environment } from 'environments/environment';
import { OrganizationService } from '../organization.service';
import { EntityDataTableCheck, entityKey, statusKey } from './entity-data-table-check-presentation';
import { EntityDataTableChecksComponent, SEARCH_DEBOUNCE_MS } from './entity-data-table-checks.component';

const CREATE = { id: 100, code: 'statusEnum.create', value: 'CREATE' };
const APPROVE = { id: 200, code: 'statusEnum.approve', value: 'APPROVE' };

const CHECKS: EntityDataTableCheck[] = [
  {
    id: 1,
    entity: 'm_loan',
    status: APPROVE,
    datatableName: 'Loan extras',
    systemDefined: false,
    productId: 2,
    productName: 'Home Loan'
  },
  {
    id: 2,
    entity: 'm_client',
    status: CREATE,
    datatableName: 'client_kyc',
    systemDefined: true
  },
  {
    id: 3,
    entity: 'm_loan',
    status: APPROVE,
    datatableName: 'Loan extras',
    systemDefined: false,
    productId: 1,
    productName: 'Personal Loan'
  }
];

describe('EntityDataTableChecksComponent', () => {
  let fixture: ComponentFixture<EntityDataTableChecksComponent>;
  let component: EntityDataTableChecksComponent;
  let permissions: string[];
  let pageItems: EntityDataTableCheck[] | undefined;
  let dialogResult: { delete?: boolean } | undefined;
  let dialog: { open: jest.Mock };
  let organizationService: { deleteEntityDataTableCheck: jest.Mock };
  let pendingApproval: { handle: jest.Mock };

  const enableRBAC = environment.productionModeEnableRBAC;

  const element = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.checks-row'));
  const names = () => rows().map((row) => row.querySelector('.checks-name-cell')!.textContent!.trim());
  const panel = () => element().querySelector<HTMLElement>('.checks-detail');
  const clickDelete = (index: number) => {
    rows()[index].querySelector<HTMLElement>('.checks-delete')!.click();
    fixture.detectChanges();
  };
  const create = () => {
    fixture = TestBed.createComponent(EntityDataTableChecksComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(async () => {
    permissions = ['ALL_FUNCTIONS'];
    pageItems = CHECKS;
    dialogResult = { delete: true };
    dialog = { open: jest.fn(() => ({ afterClosed: () => of(dialogResult) })) };
    organizationService = {
      deleteEntityDataTableCheck: jest.fn().mockReturnValue(of({ resourceId: 1 }))
    };
    pendingApproval = { handle: jest.fn().mockReturnValue(false) };
    await TestBed.configureTestingModule({
      imports: [
        EntityDataTableChecksComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useFactory: () => ({
            data: of({ entityDataTableChecks: { pageItems } })
          })
        },
        { provide: OrganizationService, useValue: organizationService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions }) }
        }
      ]
    })
      .overrideProvider(MatDialog, { useValue: dialog })
      .compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: {
        inputs: {
          Client: 'Client',
          Loan: 'Loan',
          Custom: 'Custom',
          'System Defined': 'System Defined'
        },
        permissions: { actions: { CREATE: 'Create', APPROVE: 'Approve' } }
      }
    });
    translate.setTranslation('fr', {
      labels: { permissions: { actions: { APPROVE: 'Approuver' } } }
    });
    translate.use('en');
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = enableRBAC;
  });

  it('shows what each check is for, with labels instead of codes', () => {
    create();
    const text = rows().map((row) =>
      Array.from(row.querySelectorAll('td'), (cell) => cell.textContent!.replace(/\s+/g, ' ').trim())
        .join(' ')
        .trim()
    );
    expect(text).toEqual([
      'Loan extras Loan Home Loan Approve Custom',
      'client_kyc Client Create System Defined',
      'Loan extras Loan Personal Loan Approve Custom'
    ]);
  });

  it('shows a message without a clear button when there are no checks', () => {
    pageItems = undefined;
    create();
    expect(element().querySelector('.checks-message')).not.toBeNull();
    expect(element().querySelector('.checks-message button')).toBeNull();
    expect(element().querySelector('.checks-chips')).toBeNull();
  });

  it.each([
    [
      'HOME approve',
      ['Loan extras']
    ],
    [
      'system',
      ['client_kyc']
    ],
    [
      'client',
      ['client_kyc']
    ]
  ])(
    'finds checks by "%s"',
    fakeAsync((search: string, expected: string[]) => {
      create();
      component.searchControl.setValue(search);
      tick(SEARCH_DEBOUNCE_MS);
      fixture.detectChanges();
      expect(names()).toEqual(expected);
    })
  );

  it('combines the filters, and counts the checks of each entity', () => {
    create();
    expect(component.entities().map(({ label }) => label)).toEqual([
      'Client',
      'Loan'
    ]);
    expect([...component.entityCounts().values()]).toEqual([
      3,
      2,
      1
    ]);

    component.statusControl.setValue('100');
    fixture.detectChanges();
    expect(names()).toEqual(['client_kyc']);
    expect(component.entityCounts().get('m_loan')).toBeUndefined();

    component.entityControl.setValue('m_loan');
    fixture.detectChanges();
    expect(rows()).toHaveLength(0);
    element().querySelector<HTMLElement>('.checks-message button')!.click();
    fixture.detectChanges();
    expect(rows()).toHaveLength(3);
    expect(component.hasFilters).toBe(false);
  });

  it('selects All again when the selected chip is cleared', () => {
    create();
    component.entityControl.setValue(null as never);
    expect(component.entityControl.value).toBe(component.any);
  });

  it.each([
    [
      'datatableName',
      'client_kyc'
    ],
    [
      'entity',
      'client_kyc'
    ],
    [
      'status',
      'Loan extras'
    ],
    [
      'systemDefined',
      'Loan extras'
    ]
  ])('sorts by %s', (column, first) => {
    create();
    component.sort.sort({ id: column, start: 'asc', disableClear: false });
    fixture.detectChanges();
    expect(names()[0]).toBe(first);
  });

  it('shows the details of the selected check, and hides them again', () => {
    create();
    rows()[0].click();
    fixture.detectChanges();
    expect(panel()!.textContent).toContain('Home Loan');
    expect(rows()[0].getAttribute('aria-selected')).toBe('true');

    rows()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(panel()!.textContent).toContain('client_kyc');
    expect(panel()!.textContent).not.toContain('labels.inputs.Product');

    panel()!.querySelector<HTMLElement>('.checks-detail-header button')!.click();
    fixture.detectChanges();
    expect(panel()).toBeNull();
  });

  it('opens the data table of the selected check', () => {
    create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    rows()[0].click();
    fixture.detectChanges();
    panel()!.querySelector<HTMLElement>('.checks-detail-actions button')!.click();
    expect(String(navigate.mock.calls[0][0])).toBe('/system/data-tables/Loan%20extras');
  });

  it('deletes a check after asking with what it is for, without selecting it', () => {
    create();
    clickDelete(0);
    expect(dialog.open.mock.calls[0][1]).toEqual({
      data: { deleteContext: 'Loan extras (Loan, Home Loan, Approve)' }
    });
    expect(organizationService.deleteEntityDataTableCheck).toHaveBeenCalledWith('1');
    expect(rows()).toHaveLength(2);
    expect(component.selectedId()).toBeNull();
  });

  it('closes the details of a check when it is deleted', () => {
    create();
    rows()[1].click();
    fixture.detectChanges();
    panel()!.querySelector<HTMLElement>('.checks-delete')!.click();
    fixture.detectChanges();
    expect(panel()).toBeNull();
    expect(names()).not.toContain('client_kyc');
  });

  it('clears a filter when the last check it can show is deleted', () => {
    create();
    component.entityControl.setValue('m_client');
    component.statusControl.setValue('100');
    fixture.detectChanges();
    clickDelete(0);
    expect(component.hasFilters).toBe(false);
    expect(rows()).toHaveLength(2);
  });

  it('deletes nothing when the dialog is dismissed', () => {
    dialogResult = undefined;
    create();
    clickDelete(0);
    expect(organizationService.deleteEntityDataTableCheck).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(3);
  });

  it('keeps a check whose delete awaits approval', () => {
    pendingApproval.handle.mockReturnValue(true);
    create();
    clickDelete(0);
    expect(rows()).toHaveLength(3);
  });

  it('hides the create, delete and data table buttons without permission', () => {
    permissions = ['READ_ENTITY_DATATABLE_CHECK'];
    environment.productionModeEnableRBAC = true;
    create();
    rows()[0].click();
    fixture.detectChanges();
    expect(element().querySelector('.checks-summary button')).toBeNull();
    expect(element().querySelector('.checks-delete')).toBeNull();
    expect(panel()!.querySelector('.checks-detail-actions button')).toBeNull();
  });

  it('translates the page again when the language changes', () => {
    create();
    TestBed.inject(TranslateService).use('fr');
    fixture.detectChanges();
    expect(rows()[0].textContent).toContain('Approuver');
  });
});

describe('entity data table check presentation', () => {
  it('shows the names of the server for an unknown entity or status', () => {
    const check: EntityDataTableCheck = {
      id: 9,
      entity: 'm_new',
      entityData: { id: 'NEW', code: 'm_new', value: 'New entity' },
      status: { id: 999, code: 'statusEnum.new', value: 'NEW' },
      datatableName: 'extras',
      systemDefined: false
    };
    expect(entityKey(check)).toBe('New entity');
    expect(entityKey({ ...check, entityData: undefined })).toBe('m_new');
    expect(statusKey(check)).toBe('NEW');
  });
});
