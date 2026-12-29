/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { SystemService } from 'app/system/system.service';
import { environment } from '../../../environments/environment';
import { AccessDetailsComponent } from './access-details/access-details.component';
import { EntityMapping } from './entity-access';
import { EntityToEntityMappingComponent } from './entity-to-entity-mapping.component';
import { ReviewChangesData } from './review-changes-dialog/review-changes-dialog.component';

describe('EntityToEntityMappingComponent', () => {
  const rbacEnabled = environment.productionModeEnableRBAC;

  let fixture: ComponentFixture<EntityToEntityMappingComponent>;
  let component: EntityToEntityMappingComponent;
  let service: Record<string, jest.Mock<any>>;
  let notify: jest.Mock;
  let permissions: string[];
  /** The mappings on the server. */
  let saved: EntityMapping[];

  const relations = [
    { id: 1, mappingTypes: 'office_access_to_loan_products' },
    { id: 2, mappingTypes: 'office_access_to_savings_products' },
    { id: 3, mappingTypes: 'office_access_to_fees/charges' },
    { id: 4, mappingTypes: 'role_access_to_loan_products' },
    { id: 5, mappingTypes: 'role_access_to_savings_products' }
  ];
  const HEAD = 1;
  const NORTH = 2;
  const GOLD = 10;
  const CAR = 11;

  const page = (): HTMLElement => fixture.nativeElement;
  const text = (selector: string) => page().querySelector(selector)?.textContent.replace(/\s+/g, ' ').trim();
  const selectionOf = (fromId: number, toId: number) => ({
    row: component.rows().find((row) => row.id === fromId),
    column: component.columns().find((column) => column.id === toId)
  });
  const clickCell = (fromId: number, toId: number) => {
    component.onCellClick(selectionOf(fromId, toId));
    fixture.detectChanges();
  };
  /** Answers the next dialog. */
  const answerDialog = (answer: unknown) =>
    jest.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(answer) } as any);

  function createComponent() {
    fixture = TestBed.createComponent(EntityToEntityMappingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    permissions = ['ALL_FUNCTIONS'];
    notify = jest.fn();
    saved = [{ mapId: 70, fromId: NORTH, toId: GOLD, startDate: [
          2026,
          1,
          5
        ], endDate: [
          2026,
          12,
          1
        ] }];
    service = {
      getConfigurationByName: jest.fn(() => of({ enabled: false })),
      getOffices: jest.fn(() =>
        of([
          { id: HEAD, name: 'Head Office', hierarchy: '.' },
          { id: NORTH, name: 'North', parentId: HEAD, hierarchy: '.2.' }
        ])
      ),
      getRoles: jest.fn(() => of([{ id: 5, name: 'Teller' }])),
      getLoanProducts: jest.fn(() =>
        of([
          { id: GOLD, name: 'Gold Loan' },
          { id: CAR, name: 'Car Loan' }
        ])
      ),
      getSavingProducts: jest.fn(() => of([{ id: 20, name: 'Savings' }])),
      getCharges: jest.fn(() => of([{ id: 30, name: 'Fee' }])),
      getEntitytoEntityData: jest.fn((relationId: number) => of(relationId === 1 ? [...saved] : [])),
      createMapping: jest.fn((_relationId: number, { fromId, toId }: any) => {
        saved.push({ mapId: 99, fromId, toId });
        return of({ resourceId: 99 });
      }),
      editMapping: jest.fn(() => of({ resourceId: 70 })),
      deleteMapping: jest.fn((mapId: number) => {
        saved = saved.filter((mapping) => mapping.mapId !== mapId);
        return of({ resourceId: mapId });
      })
    };

    TestBed.configureTestingModule({
      imports: [
        EntityToEntityMappingComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { entityMappings: relations } } } },
        { provide: SystemService, useValue: service },
        { provide: AuthenticationService, useFactory: () => ({ getCredentials: () => ({ permissions }) }) },
        { provide: PendingApprovalService, useValue: { notify } },
        {
          provide: Dates,
          useValue: {
            parseDate: ([
              year,
              month,
              day
            ]: number[]) => new Date(year, month - 1, day),
            formatDate: (date: Date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`,
            angularToMomentFormat: (format: string) => format,
            getMomentLocale: () => 'en'
          }
        },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 11, 29) }
        }
      ]
    });
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('should open the first type of mapping', () => {
    createComponent();

    expect(service.getEntitytoEntityData).toHaveBeenCalledWith(1, 0, 0);
    expect(page().querySelectorAll('.access-tabs button')).toHaveLength(5);
    expect(page().querySelectorAll('tbody tr')).toHaveLength(2);
    expect(component.columns().map((column) => column.name)).toEqual([
      'Gold Loan',
      'Car Loan'
    ]);
  });

  it.each([
    [
      2,
      'getOffices',
      'getSavingProducts'
    ],
    [
      3,
      'getOffices',
      'getCharges'
    ],
    [
      4,
      'getRoles',
      'getLoanProducts'
    ],
    [
      5,
      'getRoles',
      'getSavingProducts'
    ]
  ])('should load both sides of type %s', (id, holders, targets) => {
    createComponent();
    service[holders].mockClear();
    service[targets].mockClear();

    component.selectRelation(component.relations.find((relation) => relation.id === id));

    expect(service[holders]).toHaveBeenCalledTimes(1);
    expect(service[targets]).toHaveBeenCalledTimes(1);
    expect(service.getEntitytoEntityData).toHaveBeenLastCalledWith(id, 0, 0);
  });

  it('should ignore the answer of a type that was replaced by another one', () => {
    const late = new Subject<any>();
    service.getOffices.mockReturnValueOnce(late);
    createComponent();

    component.selectRelation(component.relations[3]);
    late.next([{ id: 1, name: 'Late office' }]);
    late.complete();

    expect(component.rows().map((row) => row.name)).toEqual(['Teller']);
  });

  it('should offer to try again when loading fails', () => {
    service.getLoanProducts.mockReturnValueOnce(throwError(() => new Error('offline')));
    createComponent();
    expect(page().querySelector('[role="alert"]')).not.toBeNull();

    page().querySelector<HTMLButtonElement>('[role="alert"] button').click();
    fixture.detectChanges();

    expect(page().querySelector('[role="alert"]')).toBeNull();
    expect(component.rows()).toHaveLength(2);
  });

  describe('notice', () => {
    it('should tell that Fineract does not apply the mappings of offices', () => {
      createComponent();
      expect(text('.access-notice')).toContain('office-specific-products-enabled');

      component.selectRelation(component.relations[3]);
      fixture.detectChanges();
      expect(page().querySelector('.access-notice')).toBeNull();
    });

    it.each([
      [
        'on',
        () => of({ enabled: true })
      ],
      [
        'unknown',
        () => throwError(() => new Error('forbidden'))
      ]
    ])('should not show it when the configuration is %s', (_name, answer) => {
      service.getConfigurationByName.mockImplementation(answer);
      createComponent();

      expect(page().querySelector('.access-notice')).toBeNull();
    });
  });

  it('should filter the products by name and by mapping', () => {
    createComponent();
    const names = () => component.visibleColumns().map((column) => column.name);

    component.columnFilter.setValue('unassigned');
    expect(names()).toEqual(['Car Loan']);
    component.columnFilter.setValue('linked');
    expect(names()).toEqual(['Gold Loan']);
    component.columnSearch.setValue('car');
    expect(names()).toEqual([]);

    component.clearFilters();
    expect(names()).toHaveLength(2);
  });

  it('should not say that a product is available to all offices to a user of a branch', () => {
    service.getOffices.mockReturnValue(of([{ id: NORTH, name: 'North', parentId: HEAD, hierarchy: '.2.' }]));
    createComponent();

    expect(component.access().isOpen(CAR)).toBe(false);
    expect(component.stateLabels().none).toBe('labels.inputs.Unassigned');
  });

  describe('details', () => {
    beforeEach(() => createComponent());

    it('should open a cell without changing it', () => {
      clickCell(NORTH, GOLD);

      expect(text('mifosx-access-details .details-name')).toBe('Gold Loan');
      expect(text('mifosx-access-details .details-period')).toBe('labels.inputs.Expired');
      expect(component.hasUnsavedChanges()).toBe(false);
    });

    it('should list what an office can use', () => {
      page().querySelectorAll<HTMLButtonElement>('.matrix-name-button')[1].click();
      fixture.detectChanges();
      expect(text('.details-item-name')).toBe('Gold Loan');
      expect(
        Array.from(page().querySelectorAll('.details-item-state')).map((state) => state.textContent.trim())
      ).toEqual([
        'labels.inputs.Linked',
        'labels.text.All Offices'
      ]);

      page().querySelector<HTMLButtonElement>('.details-item').click();
      expect(component.selection()).toEqual(selectionOf(NORTH, GOLD));
    });

    it('should add a mapping without dates', () => {
      clickCell(HEAD, CAR);
      answerDialog(true);

      page().querySelector<HTMLButtonElement>('.details-form button[color="primary"]').click();
      fixture.detectChanges();

      expect(service.createMapping).toHaveBeenCalledWith(1, {
        fromId: HEAD,
        toId: CAR,
        startDate: null,
        endDate: null,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      });
      expect(component.access().isLinked(HEAD, CAR)).toBe(true);
      expect(component.saving()).toBe(false);
    });

    it('should save the dates of a mapping', () => {
      clickCell(NORTH, GOLD);

      component.update({ startDate: new Date(2027, 0, 2), endDate: null });

      expect(service.editMapping).toHaveBeenCalledWith(
        70,
        expect.objectContaining({ fromId: NORTH, toId: GOLD, startDate: '2027-1-2', endDate: null })
      );
    });

    describe('with changed dates', () => {
      let periodForm: AccessDetailsComponent['periodForm'];
      const entered = new Date(2027, 0, 2);
      const submit = () => {
        page().querySelector<HTMLFormElement>('.details-form').dispatchEvent(new Event('submit'));
        fixture.detectChanges();
      };
      /** Answers the question whether to discard the changes. */
      const answerDiscard = (discard: boolean) =>
        jest
          .spyOn(TestBed.inject(MatDialog), 'open')
          .mockReturnValue({ afterClosed: () => of(discard), getState: () => 2 } as any);

      beforeEach(() => {
        clickCell(NORTH, GOLD);
        ({ periodForm } = fixture.debugElement.query(By.directive(AccessDetailsComponent))
          .componentInstance as AccessDetailsComponent);
        periodForm.controls.endDate.setValue(entered);
        periodForm.markAsDirty();
      });

      it.each([
        [
          'keep',
          false,
          1
        ],
        [
          'discard',
          true,
          2
        ]
      ])('should ask before another type is opened, and %s them', (_name, leave, relationId) => {
        const open = answerDiscard(leave);

        component.selectRelation(component.relations[1]);
        fixture.detectChanges();

        expect(open).toHaveBeenCalledTimes(1);
        expect(component.relation().id).toBe(relationId);
        expect(component.hasUnsavedChanges()).toBe(!leave);
      });

      it('should have nothing unsaved once they are saved', () => {
        expect(component.hasUnsavedChanges()).toBe(true);

        submit();

        expect(service.editMapping).toHaveBeenCalledWith(70, expect.objectContaining({ endDate: '2027-1-2' }));
        expect(component.hasUnsavedChanges()).toBe(false);
      });

      it('should keep them when another cell is not opened after all', () => {
        const open = answerDiscard(false);

        clickCell(HEAD, CAR);

        expect(open).toHaveBeenCalledTimes(1);
        expect(component.selection()).toEqual(selectionOf(NORTH, GOLD));
        expect(periodForm.value.endDate).toEqual(entered);
        expect(component.hasUnsavedChanges()).toBe(true);
      });

      it('should discard them once confirmed, and open another cell', () => {
        answerDiscard(true);

        clickCell(HEAD, CAR);

        expect(component.selection()).toEqual(selectionOf(HEAD, CAR));
        expect(periodForm.value.endDate).toBeNull();
        expect(component.hasUnsavedChanges()).toBe(false);
      });

      it.each([
        '.matrix-name-button',
        '.details-close'
      ])('should ask before %s changes the selection', (selector) => {
        const open = answerDiscard(false);

        page().querySelector<HTMLButtonElement>(selector).click();
        fixture.detectChanges();

        expect(open).toHaveBeenCalledTimes(1);
        expect(component.selection()).toEqual(selectionOf(NORTH, GOLD));
      });

      it('should still mark the same cell in edit mode without asking', () => {
        const open = answerDiscard(false);
        component.editing.set(true);

        clickCell(NORTH, GOLD);

        expect(open).not.toHaveBeenCalled();
        expect(component.changes().size).toBe(1);
        expect(periodForm.value.endDate).toEqual(entered);
      });

      it('should lock them and the selection until they are saved', () => {
        const answer = new Subject<any>();
        service.editMapping.mockReturnValueOnce(answer);
        const open = answerDiscard(true);

        submit();
        expect(periodForm.disabled).toBe(true);
        clickCell(HEAD, CAR);
        expect(open).not.toHaveBeenCalled();
        expect(component.selection()).toEqual(selectionOf(NORTH, GOLD));

        answer.next({ resourceId: 70 });
        answer.complete();
        fixture.detectChanges();
        expect(periodForm.enabled).toBe(true);
        expect(component.hasUnsavedChanges()).toBe(false);
      });

      it.each([
        [
          'the mappings are loaded again',
          () => of([...saved])
        ],
        [
          'the mappings cannot be loaded either',
          () => throwError(() => new Error('offline'))
        ]
      ])('should keep them when saving fails and %s', (_name, reload) => {
        service.editMapping.mockReturnValueOnce(throwError(() => new Error('offline')));
        service.getEntitytoEntityData.mockImplementationOnce(reload);

        submit();

        expect(component.failed()).toBe(false);
        expect(periodForm.enabled).toBe(true);
        expect(periodForm.value.endDate).toEqual(entered);
        expect(component.hasUnsavedChanges()).toBe(true);
      });
    });

    it('should delete a mapping only once confirmed', () => {
      clickCell(NORTH, GOLD);

      answerDialog(undefined);
      component.remove();
      expect(service.deleteMapping).not.toHaveBeenCalled();

      answerDialog(true);
      component.remove();
      expect(service.deleteMapping).toHaveBeenCalledWith(70);
      expect(component.access().isOpen(GOLD)).toBe(true);
    });

    it('should warn before a product stops being open to all offices', () => {
      clickCell(NORTH, CAR);
      const open = answerDialog(false);

      component.create({ startDate: null, endDate: null });

      const { changes, before, after } = open.mock.calls[0][1].data as ReviewChangesData;
      expect(changes).toEqual([{ fromId: NORTH, toId: CAR, type: 'add' }]);
      expect(before.isOpen(CAR)).toBe(true);
      expect(after.holdersOf(CAR)).toEqual([NORTH]);
      expect(service.createMapping).not.toHaveBeenCalled();
    });

    it('should warn before a product becomes open to all offices', () => {
      clickCell(NORTH, GOLD);
      const open = answerDialog(false);

      component.remove();

      const { changes, before, after } = open.mock.calls[0][1].data as ReviewChangesData;
      expect(changes).toEqual([{ fromId: NORTH, toId: GOLD, type: 'remove' }]);
      expect(before.isOpen(GOLD)).toBe(false);
      expect(after.isOpen(GOLD)).toBe(true);
      expect(service.deleteMapping).not.toHaveBeenCalled();
    });
  });

  describe('editing', () => {
    beforeEach(() => {
      createComponent();
      component.editing.set(true);
    });

    it('should mark cells and save them together, new mappings first', () => {
      const order: string[] = [];
      clickCell(NORTH, GOLD);
      clickCell(HEAD, GOLD);
      service.createMapping.mockImplementationOnce(() => {
        order.push('add');
        saved.push({ mapId: 99, fromId: HEAD, toId: GOLD });
        return of({ resourceId: 99 });
      });
      service.deleteMapping.mockImplementationOnce(() => {
        order.push('remove');
        saved = saved.filter((mapping) => mapping.mapId !== 70);
        return of({ resourceId: 70 });
      });
      expect(service.createMapping).not.toHaveBeenCalled();

      answerDialog(true);
      component.reviewChanges();

      expect(order).toEqual([
        'add',
        'remove'
      ]);
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(component.editing()).toBe(false);
      expect(component.access().holdersOf(GOLD)).toEqual([HEAD]);
    });

    it('should save nothing when the review is cancelled', () => {
      clickCell(HEAD, CAR);
      answerDialog(false);
      component.reviewChanges();

      expect(service.createMapping).not.toHaveBeenCalled();
      expect(component.hasUnsavedChanges()).toBe(true);
    });

    it('should stop at a change that fails, and keep it and the next ones', () => {
      clickCell(HEAD, GOLD);
      clickCell(NORTH, GOLD);
      service.createMapping.mockReturnValueOnce(throwError(() => new Error('refused')));
      answerDialog(true);
      component.reviewChanges();

      expect(service.deleteMapping).not.toHaveBeenCalled();
      expect(component.changes().size).toBe(2);
      expect(component.editing()).toBe(true);
      expect(component.saving()).toBe(false);
    });

    describe('when the mappings cannot be loaded after a failed save', () => {
      const offline = () => throwError(() => new Error('offline'));
      const saveButton = () => page().querySelector<HTMLButtonElement>('.access-save button[color="primary"]');
      const retry = () => {
        page().querySelector<HTMLButtonElement>('[role="alert"] button').click();
        fixture.detectChanges();
      };

      beforeEach(() => {
        clickCell(HEAD, CAR);
        clickCell(NORTH, GOLD);
        service.createMapping.mockImplementationOnce(offline);
        service.getEntitytoEntityData.mockImplementationOnce(offline);
        answerDialog(true);
        component.reviewChanges();
        fixture.detectChanges();
      });

      it('should keep the changes on retry', () => {
        expect(saveButton().disabled).toBe(true);

        service.getEntitytoEntityData.mockImplementationOnce(offline);
        retry();
        expect(component.failed()).toBe(true);
        expect(component.changes().size).toBe(2);

        retry();
        expect(component.failed()).toBe(false);
        expect(component.changes().size).toBe(2);
        expect(component.editing()).toBe(true);
        expect(saveButton().disabled).toBe(false);
      });

      it('should drop the changes that were saved after all', () => {
        saved.push({ mapId: 99, fromId: HEAD, toId: CAR });
        retry();

        expect([...component.changes().values()]).toEqual([{ fromId: NORTH, toId: GOLD, type: 'remove' }]);
      });
    });

    it('should tell once when the changes wait for approval', () => {
      clickCell(HEAD, CAR);
      clickCell(NORTH, CAR);
      service.createMapping.mockReturnValue(of({ commandId: 8, rollbackTransaction: true }));
      answerDialog(true);
      component.reviewChanges();

      expect(notify).toHaveBeenCalledTimes(1);
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(component.access().isLinked(HEAD, CAR)).toBe(false);
    });

    it('should not remove a mapping while a new one waits for approval', () => {
      clickCell(HEAD, GOLD);
      clickCell(NORTH, GOLD);
      service.createMapping.mockReturnValueOnce(of({ commandId: 8, rollbackTransaction: true }));
      const open = answerDialog(true);
      component.reviewChanges();

      expect(notify).toHaveBeenCalledTimes(1);
      expect(service.deleteMapping).not.toHaveBeenCalled();
      expect(component.mappingByCell().size).toBe(1);
      expect([...component.changes().values()]).toEqual([{ fromId: NORTH, toId: GOLD, type: 'remove' }]);
      expect(component.editing()).toBe(true);

      // Saving again does not repeat the request, and warns about what the removal does without it.
      open.mockClear();
      component.reviewChanges();
      const { after } = open.mock.calls[0][1].data as ReviewChangesData;
      expect(after.isOpen(GOLD)).toBe(true);
      expect(service.createMapping).toHaveBeenCalledTimes(1);
    });

    it('should not let changes be made while saving', () => {
      const answer = new Subject<any>();
      clickCell(HEAD, CAR);
      service.createMapping.mockReturnValueOnce(answer);
      answerDialog(true);
      component.reviewChanges();

      clickCell(NORTH, CAR);
      expect(component.changes().size).toBe(1);
    });

    it('should ask before another type is opened', () => {
      clickCell(HEAD, CAR);
      const open = jest
        .spyOn(TestBed.inject(MatDialog), 'open')
        .mockReturnValue({ afterClosed: () => of(false), getState: () => 2 } as any);

      component.selectRelation(component.relations[1]);

      expect(open).toHaveBeenCalledTimes(1);
      expect(component.relation().id).toBe(1);
      expect(component.hasUnsavedChanges()).toBe(true);
    });
  });

  describe('permissions', () => {
    it('should hide Edit from a user who can only read', () => {
      permissions = ['READ_ENTITYMAPPING'];
      createComponent();
      clickCell(NORTH, GOLD);

      expect(page().querySelector('.access-edit')).toBeNull();
      expect(page().querySelector('.details-form')).toBeNull();
      expect(page().querySelector('.details-remove')).toBeNull();
    });

    it('should show the dates of a mapping to a user who cannot change them', () => {
      permissions = ['READ_ENTITYMAPPING'];
      createComponent();
      clickCell(NORTH, GOLD);
      expect(text('.details-facts')).toContain('labels.inputs.Start Date');
      expect(text('.details-facts')).toMatch(/2026.*2026/);
    });

    it('should show the dates only in the form to a user who can change them', () => {
      createComponent();
      clickCell(NORTH, GOLD);
      expect(page().querySelector('.details-form')).not.toBeNull();
      expect(text('.details-facts')).not.toContain('labels.inputs.Start Date');
    });

    it('should not mark a mapping for removal without the permission to delete', () => {
      permissions = ['CREATE_ENTITYMAPPING'];
      createComponent();
      component.editing.set(true);

      clickCell(NORTH, GOLD);
      expect(component.changes().size).toBe(0);
      clickCell(HEAD, CAR);
      expect(component.changes().size).toBe(1);
    });
  });
});
