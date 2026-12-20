/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faCheck, faSearch, faTimes, faTrash, faUndo } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, map, Observable, of, Subject, throwError } from 'rxjs';
import enUs from 'assets/translations/en-US.json';
import esMx from 'assets/translations/es-MX.json';
import frFr from 'assets/translations/fr-FR.json';

import { ClientsService } from 'app/clients/clients.service';
import { LegalFormId } from 'app/clients/models/legal-form.enum';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { CheckerInboxCountService } from '../../checker-inbox-count.service';
import { MakerCheckerReadFailure, TasksService, toMakerCheckerRecords } from '../../tasks.service';
import { SystemService } from 'app/system/system.service';
import { MakerCheckerRecord } from './checker-inbox-audit';
import { CheckerInboxComponent } from './checker-inbox.component';

/** The slice of the `/clients` search response the customer autocomplete reads. */
interface CustomerOption {
  id: number;
  displayName: string;
}

interface CustomerLookupResponse {
  content: CustomerOption[];
}

/** Synthetic inbox rows and backend answers for the type-of-person lookups. */
interface InboxSetup {
  rows?: MakerCheckerRecord[];
  /** Answers `GET /clients/{id}?fields=id,legalForm`. */
  clientLookup?: (clientId: number) => Observable<unknown>;
  /** commandAsJson returned for pending CREATE CLIENT requests, by request ID. */
  payloads?: Record<number, string>;
  /** Why the route resolver's initial `/makercheckers` read failed. */
  failure?: MakerCheckerReadFailure;
}

describe('CheckerInboxComponent', () => {
  let component: CheckerInboxComponent;
  let fixture: ComponentFixture<CheckerInboxComponent>;
  let searchByText: jest.Mock;
  let getMakerCheckerData: jest.Mock;
  let translate: TranslateService;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  let getPendingCheckerRecord: jest.Mock;
  let getCheckerInboxDetail: jest.Mock;
  let executeMakerCheckerAction: jest.Mock;
  let deleteMakerChecker: jest.Mock;
  let openDialog: jest.Mock;
  let permissionsState: string[];
  let currentScope: string;
  let authenticated: BehaviorSubject<boolean>;
  let getClientLegalForm: jest.Mock;
  let sameMakerCheckerEnabled: boolean;

  const record = {
    maker: 'maker',
    processingResult: 'Awaiting Approval',
    clientName: 'Synthetic Client',
    clientId: 1,
    id: 23,
    actionName: 'UPDATE',
    entityName: 'CLIENT',
    resourceId: 1,
    madeOnDate: 1789064261493
  };
  const originalRbac = environment.productionModeEnableRBAC;

  function createComponent(
    customerLookup: Observable<CustomerLookupResponse> = of({ content: [] }),
    permissions: string[] = ['ALL_FUNCTIONS'],
    {
      rows = [record],
      clientLookup = (clientId) => of({ id: clientId, legalForm: { id: LegalFormId.PERSON } }),
      payloads = {},
      failure
    }: InboxSetup = {}
  ) {
    permissionsState = permissions;
    currentScope = 'session-one';
    authenticated = new BehaviorSubject(true);
    queryParams = new BehaviorSubject(convertToParamMap({}));
    getPendingCheckerRecord = jest.fn((row: typeof record) => of({ ...record, id: row.id }));
    getCheckerInboxDetail = jest.fn(() => of({ ...record, commandAsJson: '{"mobileNo":"55","password":"hidden"}' }));
    executeMakerCheckerAction = jest.fn(() => of({ commandId: 23 }));
    deleteMakerChecker = jest.fn(() => of({ commandId: 23 }));
    openDialog = jest.fn(() => ({ afterClosed: () => of({ confirm: true }) }));
    searchByText = jest.fn(() => customerLookup);
    getMakerCheckerData = jest.fn((params?: any) =>
      of(
        params?.includeJson
          ? rows.filter((row) => row.id in payloads).map((row) => ({ ...row, commandAsJson: payloads[row.id] }))
          : rows
      )
    );
    getClientLegalForm = jest.fn(clientLookup);

    TestBed.configureTestingModule({
      imports: [
        CheckerInboxComponent,
        TranslateModule.forRoot(),
        NoopAnimationsModule
      ],
      providers: [
        DatePipe,
        provideNativeDateAdapter(),
        provideRouter([]),
        {
          provide: TasksService,
          useValue: {
            getMakerCheckerData,
            getCheckerInboxDetail,
            getPendingCheckerRecord,
            executeMakerCheckerAction,
            deleteMakerChecker
          }
        },
        { provide: ClientsService, useValue: { searchByText, getClientLegalForm } },
        { provide: MatDialog, useValue: { open: openDialog } },
        { provide: CheckerInboxCountService, useValue: { scope: () => currentScope } },
        {
          provide: AuthenticationService,
          useValue: {
            isAuthenticated$: authenticated,
            getCredentials: () => (authenticated.value ? { permissions: permissionsState, username: 'reviewer' } : null)
          }
        },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        {
          provide: SystemService,
          useValue: { getConfigurationByName: jest.fn(() => of({ enabled: sameMakerCheckerEnabled })) }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: queryParams,
            data: of({
              makerCheckerResource: { scope: currentScope, rows, failure },
              makerCheckerTemplate: { actionNames: ['UPDATE'], entityNames: ['CLIENT'] }
            })
          }
        }
      ]
    });

    TestBed.inject(FaIconLibrary).addIcons(faCheck, faSearch, faTimes, faTrash, faUndo);

    fixture = TestBed.createComponent(CheckerInboxComponent);
    component = fixture.componentInstance;
    translate = TestBed.inject(TranslateService);
    translate.setTranslation('en-US', enUs);
    translate.setTranslation('fr-FR', frFr);
    translate.setTranslation('es-MX', esMx);
    fixture.detectChanges();
  }

  function render() {
    // The component is OnPush, so mark its view dirty before rendering direct state changes.
    fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
    fixture.detectChanges();
  }

  /** Switches the fixture to a real locale file so assertions cover the shipped text, not the key. */
  function useLocale(locale: 'en-US' | 'fr-FR' | 'es-MX') {
    translate.use(locale);
    render();
  }

  /** Approve, Reject and Delete in the inbox toolbar, in that order. */
  function decisionButtons(): HTMLButtonElement[] {
    render();
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.selection-toolbar button')
    );
  }

  function renderedText(): string {
    return (fixture.nativeElement as HTMLElement).textContent || '';
  }

  /** The visible type-of-person label of every rendered row, in display order. */
  function rowTypes(): string[] {
    render();
    return Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('tbody .person-type')).map(
      (label) => label.textContent.replace(label.querySelector('.visually-hidden').textContent, '').trim()
    );
  }

  /** The detail panel's type-of-person entries as "label: value". */
  function detailTypes(): string[] {
    render();
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.person-type-list > div')
    ).map(
      (entry) => `${entry.querySelector('dt').textContent.trim()}: ${entry.querySelector('dd').textContent.trim()}`
    );
  }

  beforeEach(() => {
    sameMakerCheckerEnabled = false;
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
  });

  it('clears every filter, the customer control and the options, then reloads', () => {
    createComponent();
    component.makerCheckerSearchForm.patchValue({
      makerDateTimeFrom: new Date(2026, 0, 1),
      makerDateTimeTo: new Date(2026, 11, 31),
      actionName: 'UPDATE',
      entityName: 'CLIENT',
      resourceId: '1'
    });
    component.customerControl.setValue({ id: 1, displayName: 'Web Tester' });
    component.customers = [{ id: 1, displayName: 'Web Tester' }];

    component.resetFilters();

    expect(component.makerCheckerSearchForm.value).toEqual({
      makerId: null,
      makerDateTimeFrom: null,
      makerDateTimeTo: null,
      actionName: null,
      entityName: null,
      resourceId: null
    });
    expect(component.customerControl.value).toBe('');
    expect(component.customers).toEqual([]);
    expect(getMakerCheckerData).toHaveBeenCalled();
  });

  it('does not send a cleared filter as a query parameter', () => {
    createComponent();
    component.makerCheckerSearchForm.patchValue({ actionName: 'UPDATE', resourceId: '1' });

    component.resetFilters();

    const params = getMakerCheckerData.mock.calls.at(-1)[0];
    expect(params.actionName).toBeNull();
    expect(params.resourceId).toBeNull();
    expect(params.clientId).toBeUndefined();
  });

  it('drops a customer lookup that resolves after the reset', fakeAsync(() => {
    const lookup = new Subject<CustomerLookupResponse>();
    createComponent(lookup);

    component.customerControl.setValue('web');
    tick(300);
    expect(searchByText).toHaveBeenCalledWith('web', 0, 20);

    component.resetFilters();
    lookup.next({ content: [{ id: 1, displayName: 'Web Tester' }] });
    lookup.complete();

    // Reset cancels the lookup immediately, before the next search debounce.
    expect(component.customers).toEqual([]);

    tick(300);
    expect(component.customers).toEqual([]);
  }));

  describe('operational messages', () => {
    it('renders the processing status in French with the item count', () => {
      createComponent();
      useLocale('fr-FR');

      component.processing = true;
      component.processingCount = 3;
      render();

      expect(renderedText()).toContain('Traitement de 3 élément(s) de vérification…');
      expect(renderedText()).not.toContain('Processing 3 checker item(s)');
    });

    it('renders the processed summary and failed record IDs in French', () => {
      createComponent();
      useLocale('fr-FR');

      component.actionResult = {
        action: 'approve',
        succeeded: 2,
        failed: [
          { id: 5, error: 'not allowed' },
          { id: 7 }
        ]
      };
      render();

      expect(renderedText()).toContain('4 tâches traitées : 2 réussies, 2 échouées.');
      expect(renderedText()).toContain('ID des enregistrements en échec :');
      expect(renderedText()).toContain('5: not allowed;');
      expect(renderedText()).toContain('7;');
    });

    it('renders the loading status in French', () => {
      createComponent();
      useLocale('fr-FR');

      component.loading = true;
      render();

      expect(renderedText()).toContain('Chargement de la boîte de réception du vérificateur…');
    });

    it('renders a translatable error when the maker-checkers request fails', () => {
      createComponent();
      useLocale('fr-FR');
      getMakerCheckerData.mockReturnValue(throwError(() => new Error('makercheckers request failed')));

      component.search();
      render();

      expect(renderedText()).toContain(
        'Impossible de charger la boîte de réception du vérificateur. Veuillez relancer votre recherche.'
      );
      expect(renderedText()).not.toContain('Unable to load checker inbox');
    });

    it('renders the permission message in French when no row can be actioned', () => {
      environment.productionModeEnableRBAC = true;
      createComponent(of({ content: [] }), []);
      useLocale('fr-FR');

      expect(renderedText()).toContain(
        'Vous n’avez pas l’autorisation d’agir sur les éléments de vérification de cette liste.'
      );
    });

    it('keeps the original English wording', () => {
      createComponent();
      useLocale('en-US');

      component.processing = true;
      component.processingCount = 3;
      render();
      expect(renderedText()).toContain('Processing 3 checker item(s)…');

      component.processing = false;
      component.actionResult = {
        action: 'approve',
        succeeded: 2,
        failed: [
          { id: 5, error: 'not allowed' },
          { id: 7 }
        ]
      };
      render();
      expect(renderedText()).toContain('4 tasks processed: 2 succeeded, 2 failed.');
      expect(renderedText()).toContain('Failed record IDs:');

      component.actionResult = null;
      component.loading = true;
      render();
      expect(renderedText()).toContain('Loading checker inbox…');

      component.loading = false;
      component.searchError = true;
      render();
      expect(renderedText()).toContain('Unable to load checker inbox. Please try your search again.');
    });

    it('keeps the original English permission wording', () => {
      environment.productionModeEnableRBAC = true;
      createComponent(of({ content: [] }), []);
      useLocale('en-US');

      expect(renderedText()).toContain('You do not have permission to action the checker items in this list.');
    });
  });
  it('loads resolved records with real resource, request ID, maker and timestamp', () => {
    createComponent();
    useLocale('en-US');
    expect(renderedText()).toContain('#23');
    expect(renderedText()).toContain('Synthetic Client');
    expect(renderedText()).toContain('maker');
    expect(renderedText()).toContain('2026');
    expect(getMakerCheckerData).not.toHaveBeenCalled();
    // The decision controls are present from the start, and stay disabled until a request is selected.
    expect(decisionButtons().map((button) => button.disabled)).toEqual([
      true,
      true,
      true
    ]);
  });

  it.each([
    'makerId',
    'actionName',
    'entityName',
    'resourceId'
  ])(
    'automatically queries %s and clears hidden selections immediately',
    fakeAsync((field: string) => {
      createComponent();
      component.masterToggle();
      const value = field === 'makerId' ? 7 : field === 'resourceId' ? '52' : 'UPDATE';
      component.makerCheckerSearchForm.get(field).setValue(value);
      expect(component.selection.hasValue()).toBe(false);
      expect(component.loading).toBe(true);
      tick(250);
      expect(getMakerCheckerData.mock.calls.at(-1)[0][field]).toBe(value);
    })
  );

  it('serializes valid dates and prevents queries for invalid or reversed ranges', fakeAsync(() => {
    createComponent();
    component.makerCheckerSearchForm.patchValue({
      makerDateTimeFrom: new Date(2026, 0, 2),
      makerDateTimeTo: new Date(2026, 0, 3)
    });
    tick(250);
    expect(getMakerCheckerData.mock.calls.at(-1)[0]).toMatchObject({
      makerDateTimeFrom: '02 January 2026',
      makerDateTimeTo: '03 January 2026'
    });
    getMakerCheckerData.mockClear();
    component.makerCheckerSearchForm.patchValue({ makerDateTimeTo: new Date(2025, 0, 1) });
    tick(250);
    expect(component.makerCheckerSearchForm.invalid).toBe(true);
    expect(getMakerCheckerData).not.toHaveBeenCalled();
    component.makerCheckerSearchForm.patchValue({ makerDateTimeTo: new Date('invalid') });
    tick(250);
    expect(getMakerCheckerData).not.toHaveBeenCalled();
  }));

  it('searches authoritative resource/account/name/id fields locally without a generic backend q', fakeAsync(() => {
    createComponent();
    component.customerControl.setValue('Synthetic');
    tick(300);
    expect(component.dataSource.filteredData).toHaveLength(1);
    expect(searchByText).toHaveBeenCalledWith('Synthetic', 0, 20);
    expect(getMakerCheckerData).not.toHaveBeenCalled();
    component.applyFilter('23');
    expect(component.dataSource.filteredData).toHaveLength(1);
    component.applyFilter('absent');
    expect(component.dataSource.filteredData).toHaveLength(0);
  }));

  it('queries only the selected customer ID and clears old autocomplete results', fakeAsync(() => {
    createComponent();
    component.customerControl.setValue({ id: 42, displayName: 'Test' });
    tick(300);
    expect(getMakerCheckerData.mock.calls.at(-1)[0]).toMatchObject({ clientId: 42 });
    expect(getMakerCheckerData.mock.calls.at(-1)[0]).not.toHaveProperty('q');
    component.customerControl.setValue('');
    tick(300);
    expect(getMakerCheckerData.mock.calls.at(-1)[0].clientId).toBeUndefined();
  }));

  it('cancels stale searches before a new filter debounce elapses', fakeAsync(() => {
    createComponent();
    const first = new Subject<any[]>();
    getMakerCheckerData.mockReturnValueOnce(first).mockReturnValueOnce(of([{ ...record, id: 99 }]));
    component.search();
    component.makerCheckerSearchForm.patchValue({ actionName: 'CREATE' });
    expect(first.observed).toBe(false);
    first.next([{ ...record, id: 98 }]);
    tick(250);
    expect(component.dataSource.data[0].id).toBe(99);
  }));

  it('loads details without writes and resets JSON and previous sensitive state on rapid switching', () => {
    createComponent();
    const first = new Subject<any>();
    const second = new Subject<any>();
    getCheckerInboxDetail.mockReturnValueOnce(first).mockReturnValueOnce(second);
    component.openDetail(record);
    expect(component.detailLoading).toBe(true);
    component.jsonOpen = true;
    component.openDetail({ ...record, id: 24 });
    expect(first.observed).toBe(false);
    expect(component.detail).toBeNull();
    expect(component.jsonOpen).toBe(false);
    first.next({ ...record, commandAsJson: '{"emailAddress":"old"}' });
    second.next({ ...record, id: 24, commandAsJson: '{"emailAddress":"new"}' });
    second.complete();
    expect(component.detail.id).toBe(24);
    expect(component.presentation.json).toContain('new');
    expect(component.presentation.json).not.toContain('old');
    expect(executeMakerCheckerAction).not.toHaveBeenCalled();
  });

  it('handles inaccessible and mismatched audit details conservatively', () => {
    createComponent();
    getCheckerInboxDetail
      .mockReturnValueOnce(throwError(() => new Error()))
      .mockReturnValueOnce(of({ ...record, id: 99 }));
    component.openDetail(record);
    expect(component.detailError).toBe(true);
    component.openDetail(record);
    expect(component.detailError).toBe(true);
    expect(component.detail).toBeNull();
  });

  it('renders requested-only changes, redacts JSON and disables the unsupported rejection comment', () => {
    createComponent();
    useLocale('en-US');
    component.openDetail(record);
    render();
    expect(renderedText()).toContain('Requested changes');
    expect(renderedText()).not.toContain('Previous');
    expect(renderedText()).not.toContain('hidden');
    expect(component.rejectionForm.get('comment').disabled).toBe(true);
    expect(renderedText()).toContain('cannot save a rejection reason');
  });

  it('locks own requests, missing identities, and action-specific permissions even with RBAC display disabled', () => {
    environment.productionModeEnableRBAC = false;
    createComponent(of({ content: [] }), ['UPDATE_CLIENT_CHECKER']);
    expect(component.canAction(record)).toBe(true);
    expect(component.canAction({ ...record, maker: 'REVIEWER' })).toBe(false);
    expect(component.canAction({ ...record, maker: undefined })).toBe(false);
    expect(component.canAction({ ...record, entityName: 'LOAN' })).toBe(false);
    permissionsState = ['CHECKER_SUPER_USER'];
    expect(component.canAction({ ...record, entityName: 'LOAN' })).toBe(true);
    // Fineract lets a checker super user check their own request.
    expect(component.canAction({ ...record, maker: 'reviewer' })).toBe(true);
  });

  it('keeps own requests locked for a checker while enable-same-maker-checker is off', () => {
    createComponent(of({ content: [] }), ['UPDATE_CLIENT_CHECKER']);
    expect(component.canAction({ ...record, maker: 'reviewer' })).toBe(false);
  });

  it('unlocks own requests for a checker when enable-same-maker-checker is on', () => {
    sameMakerCheckerEnabled = true;
    createComponent(of({ content: [] }), ['UPDATE_CLIENT_CHECKER']);
    expect(component.canAction({ ...record, maker: 'reviewer' })).toBe(true);
    expect(component.canAction({ ...record, maker: 'reviewer', entityName: 'LOAN' })).toBe(false);
  });

  it('gives the own-request reason only when the checker permission alone would allow the request', () => {
    createComponent(of({ content: [] }), ['UPDATE_CLIENT_CHECKER']);
    expect(component.lockedAsOwnRequest({ ...record, maker: 'reviewer' })).toBe(true);
    // Locked for the missing LOAN checker permission, not for being their own request.
    expect(component.lockedAsOwnRequest({ ...record, maker: 'reviewer', entityName: 'LOAN' })).toBe(false);
    expect(component.lockedAsOwnRequest({ ...record, entityName: 'LOAN' })).toBe(false);
  });

  it('selects only visible eligible requests and shows contextual actions only while selected', () => {
    createComponent(of({ content: [] }), ['UPDATE_CLIENT_CHECKER']);
    component.dataSource.data = [
      record,
      { ...record, id: 24, maker: 'reviewer' },
      { ...record, id: 25, maker: undefined }
    ];
    component.masterToggle();
    render();
    expect(component.selection.selected.map((row) => row.id)).toEqual([23]);
    expect(component.isAllSelected()).toBe(true);
    expect(decisionButtons().every((button) => !button.disabled)).toBe(true);
    component.applyFilter('24');
    render();
    expect(component.selection.hasValue()).toBe(false);
    expect(decisionButtons().every((button) => button.disabled)).toBe(true);
    component.masterToggle();
    expect(component.selection.hasValue()).toBe(false);
  });

  it('clears selections on sorting and refresh', () => {
    createComponent();
    component.masterToggle();
    component.setOrder(false);
    expect(component.selection.hasValue()).toBe(false);
    component.masterToggle();
    component.reload();
    expect(component.selection.hasValue()).toBe(false);
  });

  it.each([
    'approve',
    'reject',
    'delete'
  ])('confirms individual %s before sending exactly one write', (action) => {
    createComponent();
    const confirmation = new Subject<any>();
    openDialog.mockReturnValue({ afterClosed: () => confirmation });
    component.openDetail(record);
    component.decideDetail(action as any);
    expect(executeMakerCheckerAction).not.toHaveBeenCalled();
    expect(deleteMakerChecker).not.toHaveBeenCalled();
    component.decideDetail(action as any);
    expect(openDialog).toHaveBeenCalledTimes(1);
    confirmation.next({ confirm: true });
    confirmation.complete();
    if (action === 'delete') expect(deleteMakerChecker).toHaveBeenCalledTimes(1);
    else expect(executeMakerCheckerAction).toHaveBeenCalledWith(23, action);
    expect(getMakerCheckerData).toHaveBeenCalled();
  });

  it('shows the audit retention warning and unsupported comment dependency in confirmations', () => {
    createComponent();
    useLocale('en-US');
    component.masterToggle();
    component.deleteChecker();
    expect(openDialog.mock.calls[0][1].data.dialogContext).toContain('audit');
    component.masterToggle();
    component.rejectChecker();
    expect(openDialog.mock.calls[1][1].data.dialogContext).toContain('cannot save or send');
  });

  it('revalidates permissions, identity, processing status and session before writes', () => {
    createComponent(of({ content: [] }), ['UPDATE_CLIENT_CHECKER']);
    getPendingCheckerRecord.mockReturnValueOnce(of({ ...record, maker: 'reviewer' }));
    component.masterToggle();
    component.approveChecker();
    expect(executeMakerCheckerAction).not.toHaveBeenCalled();
    getPendingCheckerRecord.mockReturnValueOnce(of({ ...record, processingResult: 'Processed' }));
    component.masterToggle();
    component.approveChecker();
    expect(executeMakerCheckerAction).not.toHaveBeenCalled();
    const confirmation = new Subject<any>();
    openDialog.mockReturnValue({ afterClosed: () => confirmation });
    component.masterToggle();
    component.approveChecker();
    permissionsState = [];
    confirmation.next({ confirm: true });
    expect(executeMakerCheckerAction).not.toHaveBeenCalled();
  });

  it('does not act on another session after confirmation', () => {
    createComponent();
    const confirmation = new Subject<any>();
    openDialog.mockReturnValue({ afterClosed: () => confirmation });
    component.masterToggle();
    component.approveChecker();
    currentScope = 'session-two';
    confirmation.next({ confirm: true });
    expect(executeMakerCheckerAction).not.toHaveBeenCalled();
  });

  it('handles cancellation, no selection and duplicate submissions', () => {
    createComponent();
    component.approveChecker();
    expect(openDialog).not.toHaveBeenCalled();
    openDialog.mockReturnValueOnce({ afterClosed: () => of({ confirm: false }) });
    component.masterToggle();
    component.approveChecker();
    expect(executeMakerCheckerAction).not.toHaveBeenCalled();
    const pending = new Subject<any>();
    executeMakerCheckerAction.mockReturnValueOnce(pending);
    component.approveChecker();
    expect(component.processing).toBe(true);
    component.approveChecker();
    expect(executeMakerCheckerAction).toHaveBeenCalledTimes(1);
    pending.next({ commandId: 23 });
    pending.complete();
    expect(component.processing).toBe(false);
  });

  it('correlates mixed success, business failure, ambiguous responses and network failures without retry', () => {
    createComponent();
    const records = [
      record,
      { ...record, id: 24 },
      { ...record, id: 25 },
      { ...record, id: 26 }
    ];
    component.dataSource.data = records;
    getPendingCheckerRecord.mockImplementation((row) => of({ ...record, id: row.id }));
    executeMakerCheckerAction.mockImplementation((id) =>
      id === 23
        ? of({ commandId: id })
        : id === 24
          ? of({ resourceId: id, rollbackTransaction: true })
          : id === 25
            ? of({})
            : throwError(() => ({ status: 0 }))
    );
    component.masterToggle();
    component.approveChecker();
    expect(executeMakerCheckerAction).toHaveBeenCalledTimes(4);
    expect(component.actionResult).toMatchObject({ succeeded: 1, failed: [{ id: 24 }], unknown: [
        25,
        26
      ] });
  });

  it('bounds batch concurrency to four and rechecks queued requests', () => {
    createComponent();
    component.dataSource.data = Array.from({ length: 6 }, (_, i) => ({ ...record, id: 30 + i }));
    const writes = Array.from({ length: 6 }, () => new Subject<any>());
    getPendingCheckerRecord.mockImplementation((row) => of({ ...record, id: row.id }));
    executeMakerCheckerAction.mockImplementation((id) => writes[id - 30]);
    component.masterToggle();
    component.approveChecker();
    expect(executeMakerCheckerAction).toHaveBeenCalledTimes(4);
    permissionsState = [];
    for (const write of writes.slice(0, 4)) {
      write.next({ commandId: 1 });
      write.complete();
    }
    expect(executeMakerCheckerAction).toHaveBeenCalledTimes(4);
    expect(component.actionResult.failed.map((item) => item.id)).toEqual([
      34,
      35
    ]);
  });

  it('does not duplicate a pending automatic query after reset', fakeAsync(() => {
    createComponent();
    component.makerCheckerSearchForm.patchValue({ actionName: 'UPDATE' });
    component.resetFilters();
    tick(300);
    expect(getMakerCheckerData).toHaveBeenCalledTimes(1);
  }));

  it('discards detail and customer responses if the authorized session changes', fakeAsync(() => {
    const customers = new Subject<any>();
    createComponent(customers);
    component.customerControl.setValue('synthetic');
    tick(300);
    const details = new Subject<any>();
    getCheckerInboxDetail.mockReturnValueOnce(details);
    component.openDetail(record);
    currentScope = 'another-tenant';
    details.next({ ...record, commandAsJson: '{"emailAddress":"private"}' });
    details.complete();
    customers.next({ content: [{ id: 1, displayName: 'Private' }] });
    customers.complete();
    expect(component.detail).toBeNull();
    expect(component.presentation.json).toBe('');
    expect(component.customers).toEqual([]);
  }));
  it('clears audit data on logout, allows leaving and keeps late batch results out of a new session', () => {
    createComponent();
    const response = new Subject<any>();
    executeMakerCheckerAction.mockReturnValueOnce(response);
    component.openDetail(record);
    component.masterToggle();
    component.approveChecker();
    expect(component.canLeave).toBe(false);
    currentScope = 'logged-out';
    authenticated.next(false);
    expect(component.canLeave).toBe(true);
    expect(component.detail).toBeNull();
    expect(component.searchData).toEqual([]);
    response.next({ commandId: 23 });
    response.complete();
    expect(component.actionResult).toBeNull();
    expect(getMakerCheckerData).not.toHaveBeenCalled();
  });
  it('reacts to query-only navigation and clears detail when the target is removed', () => {
    createComponent();
    queryParams.next(convertToParamMap({ request: 23 }));
    expect(component.detail.id).toBe(23);
    queryParams.next(convertToParamMap({ request: 24 }));
    expect(component.detail).toBeNull();
    expect(getCheckerInboxDetail).toHaveBeenLastCalledWith(24);
    queryParams.next(convertToParamMap({}));
    expect(component.selectedId).toBeNull();
  });

  it('blocks stale tenant rows before confirmation even when a matching ID exists', () => {
    createComponent();
    component.masterToggle();
    currentScope = 'another-tenant';
    component.approveChecker();
    expect(openDialog).not.toHaveBeenCalled();
    expect(getPendingCheckerRecord).not.toHaveBeenCalled();
    component.reload();
    component.masterToggle();
    component.approveChecker();
    expect(executeMakerCheckerAction).toHaveBeenCalledWith(23, 'approve');
  });

  it('uses checker-scoped reads for an individual decision without audit read permission', () => {
    createComponent(of({ content: [] }), ['UPDATE_CLIENT_CHECKER']);
    component.openDetail(record);
    component.decideDetail('approve');
    expect(getPendingCheckerRecord).toHaveBeenNthCalledWith(1, record, true);
    expect(getPendingCheckerRecord).toHaveBeenNthCalledWith(2, record);
    expect(getCheckerInboxDetail).not.toHaveBeenCalled();
    expect(executeMakerCheckerAction).toHaveBeenCalledTimes(1);
  });

  it('bounds preflight and write independently and treats a write timeout as unknown', fakeAsync(() => {
    createComponent();
    getPendingCheckerRecord.mockReturnValueOnce(new Subject());
    component.masterToggle();
    component.approveChecker();
    tick(30000);
    expect(component.actionResult.failed).toEqual([{ id: 23 }]);
    expect(executeMakerCheckerAction).not.toHaveBeenCalled();
    executeMakerCheckerAction.mockReturnValueOnce(new Subject());
    component.masterToggle();
    component.approveChecker();
    tick(30000);
    expect(component.actionResult.unknown).toEqual([23]);
    expect(component.processing).toBe(false);
  }));

  it('classifies a 2xx response decoding error as unknown', () => {
    createComponent();
    executeMakerCheckerAction.mockReturnValueOnce(throwError(() => ({ status: 200 })));
    component.masterToggle();
    component.approveChecker();
    expect(component.actionResult.unknown).toEqual([23]);
    expect(component.actionResult.failed).toEqual([]);
  });

  describe('type of person', () => {
    const row = (id: number, fields: Partial<MakerCheckerRecord>): MakerCheckerRecord => ({
      ...record,
      clientName: undefined,
      id,
      ...fields
    });
    /** One row per classification, newest first: 36 … 31. */
    const mixedRows = [
      row(36, { actionName: 'UPDATE', entityName: 'CLIENT', clientId: 52, clientName: 'Synthetic Person' }),
      row(35, { actionName: 'UPDATE', entityName: 'CLIENT', clientId: 53, clientName: 'Synthetic Company' }),
      row(34, { actionName: 'ACTIVATE', entityName: 'CLIENT', clientId: 54, clientName: 'Synthetic No Form' }),
      row(33, { actionName: 'UPDATE', entityName: 'CLIENT', clientId: 55, clientName: 'Synthetic Restricted' }),
      row(32, { actionName: 'CREATE', entityName: 'ACCOUNTINGRULE', clientId: undefined, resourceId: 9 }),
      row(31, { actionName: 'APPROVE', entityName: 'LOAN', clientId: undefined, loanId: 49, resourceId: 49 })
    ];
    const mixedLookup = (clientId: number): Observable<unknown> =>
      clientId === 55
        ? throwError(() => ({ status: 403 }))
        : of({ id: clientId, legalForm: clientId === 54 ? null : { id: clientId === 52 ? 1 : 2 } });

    it('labels individuals, legal entities, unknown, unavailable and non-customer requests', () => {
      createComponent(undefined, undefined, { rows: mixedRows, clientLookup: mixedLookup });
      useLocale('en-US');

      expect(rowTypes()).toEqual([
        'Individual',
        'Legal Entity',
        'Unknown',
        'Unavailable',
        'Not applicable',
        'Unknown'
      ]);
      // Only verified client IDs are read; the loan resource ID and the accounting rule are never sent.
      expect(getClientLegalForm.mock.calls.map(([id]) => id)).toEqual([
        52,
        53,
        54,
        55
      ]);
      // A denied lookup keeps every request reviewable.
      expect(component.dataSource.filteredData).toHaveLength(6);
      expect(component.searchError).toBe(false);
      expect(component.canAction(mixedRows[3])).toBe(true);
    });

    it('shows a mismatched client response as unavailable instead of trusting it', () => {
      createComponent(undefined, undefined, {
        rows: [mixedRows[0]],
        clientLookup: () => of({ id: 99, legalForm: { id: LegalFormId.ENTITY } })
      });
      useLocale('en-US');
      expect(rowTypes()).toEqual(['Unavailable']);
    });

    it('shows the legalFormId a pending CREATE CLIENT submitted as requested, without a client lookup', () => {
      const created = row(40, {
        actionName: 'CREATE',
        entityName: 'CLIENT',
        clientId: undefined,
        resourceId: undefined
      });
      const malformed = row(41, {
        actionName: 'CREATE',
        entityName: 'CLIENT',
        clientId: undefined,
        resourceId: undefined
      });
      const withoutType = row(42, { actionName: 'CREATE', entityName: 'CLIENT', clientId: undefined });
      createComponent(undefined, undefined, {
        rows: [
          created,
          malformed,
          withoutType
        ],
        payloads: {
          40: '{"fullname":"Synthetic Holdings SA","mobileNo":"5500000000","legalFormId":2}',
          41: '{"legalFormId":',
          42: '{"firstname":"Synthetic"}'
        }
      });
      useLocale('en-US');

      expect(rowTypes()).toEqual([
        'Unknown',
        'Unknown',
        'Requested: Legal Entity'
      ]);
      expect(getMakerCheckerData).toHaveBeenCalledTimes(1);
      expect(getMakerCheckerData).toHaveBeenCalledWith({
        actionName: 'CREATE',
        entityName: 'CLIENT',
        includeJson: true
      });
      expect(getClientLegalForm).not.toHaveBeenCalled();
      // Only the legal form is taken from the payload; other submitted data stays out of the list.
      expect(fixture.nativeElement.querySelector('table').textContent).not.toContain('Synthetic Holdings');
      expect(fixture.nativeElement.querySelector('table').textContent).not.toContain('5500000000');

      getCheckerInboxDetail.mockReturnValueOnce(of({ ...created, commandAsJson: '{"legalFormId":2.0}' }));
      component.openDetail(created);
      expect(detailTypes()).toEqual(['Requested type of person: Legal Entity']);
      getCheckerInboxDetail.mockReturnValueOnce(of({ ...malformed, commandAsJson: '{"legalFormId":' }));
      component.openDetail(malformed);
      expect(detailTypes()).toEqual(['Requested type of person: Unknown']);
      expect(renderedText()).toContain('cannot be safely displayed');
    });

    it('reads pending creations that arrive during an earlier payload read once it settles, never after it is cancelled', fakeAsync(() => {
      const pendingCreation = (id: number) =>
        row(id, { actionName: 'CREATE', entityName: 'CLIENT', clientId: undefined, resourceId: undefined });
      const payloadReads: Subject<MakerCheckerRecord[]>[] = [];
      let list = [pendingCreation(40)];
      createComponent(undefined, undefined, { rows: [] });
      useLocale('en-US');
      // Payload reads stay open until the test answers them, like a real HTTP response.
      getMakerCheckerData.mockImplementation((params?: { includeJson?: boolean }) => {
        if (!params?.includeJson) return of(list);
        const read = new Subject<MakerCheckerRecord[]>();
        payloadReads.push(read);
        return read;
      });
      const answer = (read: Subject<MakerCheckerRecord[]>, payloads: Record<number, string>) => {
        read.next(
          Object.entries(payloads).map(
            ([
              id,
              json
            ]) => ({ ...pendingCreation(Number(id)), commandAsJson: json })
          )
        );
        read.complete();
      };

      component.makerCheckerSearchForm.patchValue({ actionName: 'CREATE' });
      tick(250);
      expect(payloadReads).toHaveLength(1);
      // Request 41 arrives with a new list while the read for 40 is still open.
      list = [
        pendingCreation(40),
        pendingCreation(41)
      ];
      component.makerCheckerSearchForm.patchValue({ entityName: 'CLIENT' });
      tick(250);
      expect(payloadReads).toHaveLength(1);

      answer(payloadReads[0], { 40: '{"legalFormId":2}' });
      expect(payloadReads).toHaveLength(2);
      answer(payloadReads[1], { 40: '{"legalFormId":2}', 41: '{"legalFormId":1}' });
      expect(rowTypes()).toEqual([
        'Requested: Individual',
        'Requested: Legal Entity'
      ]);
      expect(payloadReads).toHaveLength(2);

      // A refresh cancels the open read without a follow-up; only the refreshed list is read.
      list = [
        pendingCreation(40),
        pendingCreation(41),
        pendingCreation(42)
      ];
      component.makerCheckerSearchForm.patchValue({ resourceId: '7' });
      tick(250);
      expect(payloadReads).toHaveLength(3);
      component.reload();
      expect(payloadReads[2].observed).toBe(false);
      expect(payloadReads).toHaveLength(4);

      // Destroying the component cancels the open read without a follow-up either.
      list = [
        ...list,
        pendingCreation(43)
      ];
      component.makerCheckerSearchForm.patchValue({ resourceId: '8' });
      tick(250);
      fixture.destroy();
      expect(payloadReads[3].observed).toBe(false);
      expect(payloadReads).toHaveLength(4);
    }));

    it('keeps a requested legal-form change apart from the current classification', () => {
      createComponent(undefined, undefined, { rows: [mixedRows[0]] });
      useLocale('en-US');
      getCheckerInboxDetail.mockReturnValueOnce(of({ ...mixedRows[0], commandAsJson: '{"legalFormId":2}' }));
      component.openDetail(mixedRows[0]);

      expect(detailTypes()).toEqual([
        'Current type of person: Individual',
        'Requested type of person: Legal Entity'
      ]);
      expect(rowTypes()).toEqual(['Individual']);
      getCheckerInboxDetail.mockReturnValueOnce(of({ ...mixedRows[0], commandAsJson: '{"mobileNo":"55"}' }));
      component.openDetail(mixedRows[0]);
      expect(detailTypes()).toEqual(['Current type of person: Individual']);
    });

    it('labels requests without a customer as not applicable in the details', () => {
      createComponent(undefined, undefined, { rows: mixedRows, clientLookup: mixedLookup });
      useLocale('en-US');
      getCheckerInboxDetail.mockReturnValueOnce(of({ ...mixedRows[4], commandAsJson: '{}' }));
      component.openDetail(mixedRows[4]);
      expect(detailTypes()).toEqual(['Type of person: Not applicable']);
    });

    it('reads each client once, at most four at a time, and the selected request first', () => {
      const pending = new Map<number, Subject<unknown>>();
      const clients = [
        1,
        2,
        3,
        4,
        5,
        6,
        1,
        2
      ];
      const rows = clients.map((clientId, index) =>
        row(101 + index, { actionName: 'UPDATE', entityName: 'CLIENT', clientId })
      );
      createComponent(undefined, undefined, {
        rows,
        clientLookup: (clientId) => {
          const response = new Subject<unknown>();
          pending.set(clientId, response);
          return response;
        }
      });
      const inFlight = () => [...pending.values()].filter((response) => response.observed).length;
      const answer = (clientId: number) => {
        pending.get(clientId).next({ id: clientId, legalForm: { id: LegalFormId.PERSON } });
        pending.get(clientId).complete();
      };
      const requested = () => getClientLegalForm.mock.calls.map(([id]) => id);

      // Display order is newest first: clients 2, 1, 6, 5, 4, 3.
      expect(requested()).toEqual([
        2,
        1,
        6,
        5
      ]);
      expect(inFlight()).toBe(4);
      getCheckerInboxDetail.mockReturnValueOnce(new Subject());
      component.openDetail(rows[2]);
      answer(2);
      expect(requested()).toEqual([
        2,
        1,
        6,
        5,
        3
      ]);
      expect(inFlight()).toBe(4);
      [
        1,
        6,
        5,
        3
      ].forEach(answer);
      answer(4);
      expect(requested()).toEqual([
        2,
        1,
        6,
        5,
        3,
        4
      ]);
      expect(inFlight()).toBe(0);
      component.makerCheckerSearchForm.patchValue({ makerId: '' });
      component.setOrder(false);
      expect(getClientLegalForm).toHaveBeenCalledTimes(6);
    });

    it('never lets a late response for one client change another selected request', () => {
      const responses = new Map<number, Subject<unknown>>();
      createComponent(undefined, undefined, {
        rows: mixedRows.slice(0, 2),
        clientLookup: (clientId) => {
          responses.set(clientId, new Subject<unknown>());
          return responses.get(clientId);
        }
      });
      useLocale('en-US');
      getCheckerInboxDetail
        .mockReturnValueOnce(of({ ...mixedRows[0], commandAsJson: '{}' }))
        .mockReturnValueOnce(of({ ...mixedRows[1], commandAsJson: '{}' }));
      component.openDetail(mixedRows[0]);
      component.openDetail(mixedRows[1]);
      responses.get(52).next({ id: 52, legalForm: { id: LegalFormId.PERSON } });
      expect(detailTypes()).toEqual(['Current type of person: Checking…']);
      responses.get(53).next({ id: 52, legalForm: { id: LegalFormId.PERSON } });
      expect(detailTypes()).toEqual(['Current type of person: Unavailable']);
      expect(rowTypes()).toEqual([
        'Individual',
        'Unavailable'
      ]);
    });

    it('rereads classifications after a refresh and after the tenant, user or session changes', fakeAsync(() => {
      createComponent();
      expect(getClientLegalForm).toHaveBeenCalledTimes(1);
      component.makerCheckerSearchForm.patchValue({ actionName: 'UPDATE' });
      tick(250);
      expect(getClientLegalForm).toHaveBeenCalledTimes(1);
      component.reload();
      expect(getClientLegalForm).toHaveBeenCalledTimes(2);
      currentScope = 'another-tenant';
      component.search();
      expect(getClientLegalForm).toHaveBeenCalledTimes(3);
      component.personTypeControl.setValue(LegalFormId.PERSON);
      authenticated.next(false);
      expect(component.personTypeControl.value).toBe('');
      expect(component.personTypeLabel(record)).toBe('checkerInbox.review.personLoading');
    }));

    it('filters the loaded requests by confirmed type of person without a new inbox query', () => {
      createComponent(undefined, undefined, { rows: mixedRows, clientLookup: mixedLookup });
      useLocale('en-US');
      const queries = getMakerCheckerData.mock.calls.length;
      component.masterToggle();
      expect(component.selection.selected).toHaveLength(6);
      getCheckerInboxDetail.mockReturnValueOnce(of({ ...mixedRows[1], commandAsJson: '{}' }));
      component.openDetail(mixedRows[1]);

      component.personTypeControl.setValue(LegalFormId.PERSON);
      expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([36]);
      expect(component.selection.hasValue()).toBe(false);
      expect(component.selectedId).toBeNull();
      render();
      expect(renderedText()).toContain('3 customer request(s) without a confirmed type of person are hidden');
      expect(renderedText()).toContain('1 of 6 pending shown');
      component.masterToggle();
      expect(component.selection.selected.map((item) => item.id)).toEqual([36]);

      component.personTypeControl.setValue(LegalFormId.ENTITY);
      expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([35]);
      expect(component.selection.hasValue()).toBe(false);
      component.applyFilter('company');
      expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([35]);
      component.applyFilter('person');
      expect(component.dataSource.filteredData).toEqual([]);
      component.applyFilter('');

      component.personTypeControl.setValue('');
      expect(component.dataSource.filteredData).toHaveLength(6);
      expect(getMakerCheckerData.mock.calls).toHaveLength(queries);
    });

    it('shows a request once its classification arrives while a type filter is active', () => {
      const response = new Subject<unknown>();
      createComponent(undefined, undefined, { rows: [mixedRows[1]], clientLookup: () => response });
      component.personTypeControl.setValue(LegalFormId.ENTITY);
      expect(component.dataSource.filteredData).toEqual([]);
      expect(component.unclassifiedCount()).toBe(1);
      response.next({ id: 53, legalForm: { id: LegalFormId.ENTITY } });
      expect(component.dataSource.filteredData.map((item) => item.id)).toEqual([35]);
      expect(component.unclassifiedCount()).toBe(0);
    });

    it('resets the type filter with the other filters and never sends it to the inbox API', fakeAsync(() => {
      createComponent();
      component.personTypeControl.setValue(LegalFormId.ENTITY);
      component.makerCheckerSearchForm.patchValue({ entityName: 'CLIENT' });
      tick(250);
      expect(getMakerCheckerData.mock.calls.at(-1)[0]).toEqual(
        expect.objectContaining({ entityName: 'CLIENT', clientId: undefined })
      );
      expect(Object.keys(getMakerCheckerData.mock.calls.at(-1)[0]).sort()).toEqual([
        'actionName',
        'clientId',
        'entityName',
        'makerDateTimeFrom',
        'makerDateTimeTo',
        'makerId',
        'resourceId'
      ]);
      component.resetFilters();
      expect(component.personTypeControl.value).toBe('');
      expect(component.makerCheckerSearchForm.value.entityName).toBeNull();
      expect(component.dataSource.filteredData).toHaveLength(1);
    }));

    it('locks the type filter during a decision and never makes the type an approval condition', () => {
      createComponent(undefined, undefined, { rows: [mixedRows[3]], clientLookup: mixedLookup });
      const closed = new Subject<unknown>();
      openDialog.mockReturnValueOnce({ afterClosed: () => closed });
      getCheckerInboxDetail.mockReturnValueOnce(of({ ...mixedRows[3], commandAsJson: '{}' }));
      component.openDetail(mixedRows[3]);
      expect(component.detailEligible()).toBe(true);
      component.decideDetail('approve');
      expect(component.personTypeControl.disabled).toBe(true);
      closed.next({ confirm: true });
      expect(component.personTypeControl.enabled).toBe(true);
      expect(executeMakerCheckerAction).toHaveBeenCalledWith(33, 'approve');
    });

    it('renders Mexican Spanish labels and keeps the technical entity filter distinct', () => {
      createComponent(undefined, undefined, { rows: mixedRows, clientLookup: mixedLookup });
      useLocale('es-MX');
      expect(rowTypes()).toEqual([
        'Persona Física',
        'Persona Moral',
        'Desconocido',
        'No disponible',
        'No aplica',
        'Desconocido'
      ]);
      const labels = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('.filter-controls mat-label')
      ).map((label) => label.textContent.trim());
      expect(labels).toContain('Entidad');
      expect(labels).toContain('Tipo de persona');
      expect(labels).not.toContain('Persona Moral');
    });
  });
  describe('persistent decision toolbar (WEB-1692)', () => {
    function toolbar(): HTMLElement | null {
      render();
      return fixture.nativeElement.querySelector('.selection-toolbar');
    }

    it('shows Approve, Reject and Delete to a checker before any selection, disabled with an explanation', () => {
      createComponent();
      useLocale('en-US');
      const buttons = decisionButtons();
      expect(buttons).toHaveLength(3);
      [
        'Approve',
        'Reject',
        'Delete'
      ].forEach((label, index) => expect(buttons[index].textContent).toContain(label));
      expect(buttons.every((button) => button.disabled)).toBe(true);
      expect(buttons.every((button) => button.getAttribute('aria-describedby') === 'checker-decision-hint')).toBe(true);
      expect(fixture.nativeElement.querySelector('#checker-decision-hint').textContent).toContain(
        'Select at least one eligible pending request to approve, reject or delete it.'
      );
      expect(toolbar().textContent).toContain('0 selected');
      // Delete is a direct control, not hidden in an overflow menu.
      expect(fixture.nativeElement.querySelector('[aria-label="More actions"]')).toBeNull();
    });

    it('keeps the disabled controls on an empty inbox and explains when requests appear', () => {
      createComponent(undefined, ['ALL_FUNCTIONS'], { rows: [] });
      useLocale('en-US');
      expect(decisionButtons().map((button) => button.disabled)).toEqual([
        true,
        true,
        true
      ]);
      expect(renderedText()).toContain('No checker inbox data available for this account');
      expect(renderedText()).toContain('appear here while they await a decision');
      expect(renderedText()).not.toContain('for this search');
      expect(renderedText()).toContain('0 pending');
    });

    it('tells a search without matches apart from an empty inbox', fakeAsync(() => {
      createComponent();
      useLocale('en-US');
      getMakerCheckerData.mockReturnValue(of([]));
      component.makerCheckerSearchForm.get('actionName').setValue('DELETE');
      tick(250);
      render();
      expect(renderedText()).toContain('No checker inbox data available for this search');
      expect(renderedText()).toContain('Reset the filters to see every pending request.');
      component.resetFilters();
      tick(300);
      render();
      expect(getMakerCheckerData.mock.calls.at(-1)[0].actionName).toBeNull();
      expect(renderedText()).toContain('No checker inbox data available for this account');
      expect(renderedText()).not.toContain('for this search');
    }));

    it.each([
      [
        ['ALL_FUNCTIONS'],
        true
      ],
      [
        ['CHECKER_SUPER_USER'],
        true
      ],
      [
        ['UPDATE_CLIENT_CHECKER'],
        true
      ],
      [
        [
          'READ_CLIENT',
          'UPDATE_CLIENT'
        ],
        false
      ],
      [
        [],
        false
      ]
    ])('offers decision controls to %j: %s', (permissions, shown) => {
      createComponent(undefined, permissions);
      expect(!!toolbar()).toBe(shown);
    });

    it('removes the controls and the selection when the session ends', () => {
      createComponent();
      component.masterToggle();
      expect(component.canDecide()).toBe(true);
      authenticated.next(false);
      expect(toolbar()).toBeNull();
      expect(component.decisionTargets()).toEqual([]);
      expect(component.canDecide()).toBe(false);
    });

    it('enables decisions only for a settled, current, eligible and pending selection', () => {
      createComponent();
      useLocale('en-US');
      component.masterToggle();
      expect(component.canDecide()).toBe(true);
      expect(decisionButtons().every((button) => !button.disabled)).toBe(true);
      expect(toolbar().textContent).toContain('1 selected');
      expect(fixture.nativeElement.querySelector('#checker-decision-hint')).toBeNull();
      for (const state of [
        'loading',
        'searchError',
        'confirming',
        'processing'
      ] as const) {
        component[state] = true;
        expect(component.canDecide()).toBe(false);
        expect(decisionButtons().every((button) => button.disabled)).toBe(true);
        component[state] = false;
      }
      // A list loaded for another session, tenant or user is stale.
      currentScope = 'session-two';
      expect(component.canDecide()).toBe(false);
      currentScope = 'session-one';
      expect(component.canDecide()).toBe(true);
      // A request that is no longer pending is not a target, even while selected.
      component.selection.clear();
      component.selection.select({ ...record, processingResult: 'Processed' });
      expect(component.decisionTargets()).toEqual([]);
      expect(component.canDecide()).toBe(false);
      component.approveChecker();
      expect(openDialog).not.toHaveBeenCalled();
    });

    it('never makes own or unauthorized requests selectable through the toolbar', () => {
      createComponent(undefined, ['UPDATE_CLIENT_CHECKER'], {
        rows: [
          { ...record, id: 41, maker: 'reviewer' },
          { ...record, id: 42, entityName: 'LOAN' },
          { ...record, id: 43, maker: undefined }
        ]
      });
      component.masterToggle();
      component.toggleRow(component.dataSource.data[0]);
      expect(component.selection.hasValue()).toBe(false);
      expect(decisionButtons().every((button) => button.disabled)).toBe(true);
      component.deleteChecker();
      expect(openDialog).not.toHaveBeenCalled();
    });

    it('derives eligibility from canAction, so the WEB-1752 same-maker-checker rule applies unchanged', () => {
      // A plain checker: own requests stay locked here with or without WEB-1752 and enable-same-maker-checker off.
      createComponent(undefined, ['UPDATE_CLIENT_CHECKER'], { rows: [{ ...record, maker: 'reviewer' }] });
      component.masterToggle();
      expect(component.canDecide()).toBe(false);
      // WEB-1752 widens canAction() when Fineract lets a user check their own request.
      jest.spyOn(component, 'canAction').mockReturnValue(true);
      component.masterToggle();
      expect(component.canDecide()).toBe(true);
      component.approveChecker();
      expect(openDialog).toHaveBeenCalledTimes(1);
    });

    it.each([
      [
        'approve',
        0
      ],
      [
        'reject',
        1
      ],
      [
        'delete',
        2
      ]
    ] as const)(
      'sends %s through the toolbar once, with the audit command ID, and refreshes the inbox',
      (action, index) => {
        const audit = { ...record, id: 31, resourceId: 7, clientId: 7 };
        createComponent(undefined, ['ALL_FUNCTIONS'], { rows: [audit] });
        useLocale('en-US');
        executeMakerCheckerAction.mockReturnValue(of({ commandId: 31 }));
        deleteMakerChecker.mockReturnValue(of({ commandId: 31 }));
        const confirmation = new Subject<any>();
        openDialog.mockReturnValue({ afterClosed: () => confirmation });
        component.masterToggle();
        decisionButtons()[index].click();
        // The open confirmation disables the toolbar and ignores a second click.
        expect(decisionButtons().every((button) => button.disabled)).toBe(true);
        component.approveChecker();
        component.deleteChecker();
        expect(openDialog).toHaveBeenCalledTimes(1);
        const data = openDialog.mock.calls[0][1].data;
        expect(data.dialogContext).toContain('#31');
        expect(data.type).toBe(action === 'approve' ? 'Basic' : 'Strong');
        if (action === 'delete')
          expect(data.dialogContext).toContain(
            'Only the pending maker-checker request is deleted, not the customer, account or financial record'
          );
        else expect(data.dialogContext).not.toContain('Only the pending maker-checker request');
        expect(getPendingCheckerRecord).not.toHaveBeenCalled();
        const reads = getMakerCheckerData.mock.calls.length;
        confirmation.next({ confirm: true });
        confirmation.complete();
        expect(getPendingCheckerRecord).toHaveBeenCalledTimes(1);
        if (action === 'delete') {
          expect(deleteMakerChecker).toHaveBeenCalledWith(31);
          expect(executeMakerCheckerAction).not.toHaveBeenCalled();
        } else {
          expect(executeMakerCheckerAction).toHaveBeenCalledWith(31, action);
          expect(deleteMakerChecker).not.toHaveBeenCalled();
        }
        expect(component.actionResult).toEqual({ action, succeeded: 1, failed: [], unknown: [] });
        expect(getMakerCheckerData.mock.calls.length).toBeGreaterThan(reads);
      }
    );

    it('does not decide when the request stopped being pending during the confirmation', () => {
      createComponent();
      const confirmation = new Subject<any>();
      openDialog.mockReturnValue({ afterClosed: () => confirmation });
      component.masterToggle();
      component.approveChecker();
      getPendingCheckerRecord.mockReturnValueOnce(of(undefined));
      confirmation.next({ confirm: true });
      expect(executeMakerCheckerAction).not.toHaveBeenCalled();
      expect(component.actionResult.failed).toEqual([{ id: 23 }]);
    });

    it('opens in an error state when the initial read failed, and recovers on refresh', () => {
      createComponent(undefined, ['ALL_FUNCTIONS'], { rows: [], failure: 'load' });
      useLocale('en-US');
      expect(renderedText()).toContain('Unable to load checker inbox');
      expect(renderedText()).not.toContain('No checker inbox data available');
      expect(fixture.nativeElement.querySelector('.inbox-footer').textContent).toContain('Unavailable');
      expect(decisionButtons().every((button) => button.disabled)).toBe(true);
      getMakerCheckerData.mockReturnValue(of([record]));
      component.reload();
      render();
      expect(renderedText()).not.toContain('Unable to load checker inbox');
      expect(renderedText()).toContain('#23');
      expect(renderedText()).toContain('1 pending');
    });

    it.each([
      [
        'forbidden',
        { status: 403 },
        'Fineract denied this user access to the checker inbox.'
      ],
      [
        'invalid',
        of({ unexpected: true }),
        'The checker inbox response could not be read.'
      ]
    ] as const)('shows the same %s state for the initial read as for Refresh', (failure, refreshAnswer, message) => {
      createComponent(undefined, ['ALL_FUNCTIONS'], { rows: [], failure });
      useLocale('en-US');
      expect(renderedText()).toContain(message);
      expect(decisionButtons().every((button) => button.disabled)).toBe(true);
      getMakerCheckerData.mockReturnValue(
        refreshAnswer instanceof Observable
          ? refreshAnswer.pipe(map(toMakerCheckerRecords))
          : throwError(() => refreshAnswer)
      );
      component.reload();
      render();
      expect(renderedText()).toContain(message);
      expect(renderedText()).not.toContain('No checker inbox data available');
    });

    it('names a denied or unreadable inbox response instead of showing an empty inbox', () => {
      createComponent();
      useLocale('en-US');
      getMakerCheckerData.mockReturnValue(throwError(() => ({ status: 403 })));
      component.search();
      render();
      expect(renderedText()).toContain('Fineract denied this user access to the checker inbox.');
      // Through the service's own validation, which rejects a response that is not a list.
      getMakerCheckerData.mockReturnValue(of({ unexpected: true }).pipe(map(toMakerCheckerRecords)));
      component.search();
      render();
      expect(renderedText()).toContain('The checker inbox response could not be read.');
      getMakerCheckerData.mockReturnValue(throwError(() => ({ status: 0 })));
      component.search();
      render();
      expect(renderedText()).toContain('Unable to load checker inbox');
      expect(renderedText()).not.toContain('No checker inbox data available');
      expect(decisionButtons().every((button) => button.disabled)).toBe(true);
    });

    it('shows the processing status and the submitted date of each pending request', () => {
      createComponent();
      useLocale('en-US');
      const row: HTMLElement = fixture.nativeElement.querySelector('tbody tr');
      expect(row.querySelector('.mat-column-status').textContent.trim()).toBe('Pending');
      expect(row.querySelector('.mat-column-user').textContent).toContain('Submitted');
      expect(row.querySelector('.mat-column-id').textContent.trim()).toBe('#23');
      expect(renderedText()).not.toMatch(/completed|checked on/i);
    });
  });
});
