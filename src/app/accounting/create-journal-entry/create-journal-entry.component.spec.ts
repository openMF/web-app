/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { AccountingService } from '../accounting.service';
import { CreateJournalEntryComponent } from './create-journal-entry.component';
import { createLineForm } from './journal-lines';

describe('CreateJournalEntryComponent unsaved changes', () => {
  let component: CreateJournalEntryComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              offices: [],
              currencies: { selectedCurrencyOptions: [] },
              paymentTypes: [],
              glAccounts: [],
              globalConfig: { enabled: false }
            })
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: AccountingService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 0, 1) } },
        { provide: Dates, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: PopoverService, useValue: {} },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    component = TestBed.runInInjectionContext(() => new CreateJournalEntryComponent());
    component.ngOnInit();
  });

  it('has nothing to lose on a freshly opened journal entry', () => {
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('does not count a blank line as unsaved changes', () => {
    component.lineForms.push(createLineForm());
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('reports unsaved changes once the user has entered something', () => {
    component.journalEntryForm.get('comments').setValue('Opening balance');
    component.journalEntryForm.get('comments').markAsDirty();
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('lets the page go once the entry has been submitted', () => {
    component.journalEntryForm.markAsDirty();
    component.isSubmitting = true;
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('does not report a posted entry as unsaved when the redirect fails', async () => {
    const services = component as any;
    services.accountingService = { createJournalEntry: jest.fn(() => of({ transactionId: 7 })) };
    services.router = { navigate: jest.fn(() => Promise.resolve(false)) };
    services.settingsService = { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' };
    services.cdr = { markForCheck: jest.fn() };
    services.submitIdempotencyKey = 'journal-entry-key';
    Object.defineProperty(component.journalEntryForm, 'invalid', { get: () => false });
    component.journalEntryForm.get('comments').setValue('Opening balance');
    component.journalEntryForm.get('comments').markAsDirty();

    component.submit();
    await Promise.resolve();

    expect(component.isSubmitting).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(false);

    component.journalEntryForm.get('comments').setValue('Opening balance, corrected');
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('keeps edits made while the entry was being posted as unsaved when the redirect fails', async () => {
    const posted = new Subject<any>();
    const services = component as any;
    services.accountingService = { createJournalEntry: jest.fn(() => posted.asObservable()) };
    services.router = { navigate: jest.fn(() => Promise.resolve(false)) };
    services.settingsService = { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' };
    services.cdr = { markForCheck: jest.fn() };
    services.submitIdempotencyKey = 'journal-entry-key';
    Object.defineProperty(component.journalEntryForm, 'invalid', { get: () => false });
    component.journalEntryForm.get('comments').setValue('Opening balance');
    component.journalEntryForm.get('comments').markAsDirty();

    component.submit();
    component.journalEntryForm.get('comments').setValue('Opening balance, corrected');
    posted.next({ transactionId: 7 });
    await Promise.resolve();

    expect(component.isSubmitting).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('asks about edits made while the entry is still being posted', () => {
    const services = component as any;
    services.accountingService = { createJournalEntry: jest.fn(() => new Subject<any>().asObservable()) };
    services.settingsService = { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' };
    services.cdr = { markForCheck: jest.fn() };
    services.submitIdempotencyKey = 'journal-entry-key';
    Object.defineProperty(component.journalEntryForm, 'invalid', { get: () => false });
    component.journalEntryForm.get('comments').setValue('Opening balance');
    component.journalEntryForm.get('comments').markAsDirty();

    component.submit();
    expect(component.hasUnsavedChanges()).toBe(false);

    component.journalEntryForm.get('comments').setValue('Opening balance, corrected');
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('asks about edits made while the entry was being posted when the page moves on', () => {
    const posted = new Subject<any>();
    const services = component as any;
    services.accountingService = { createJournalEntry: jest.fn(() => posted.asObservable()) };
    services.router = { navigate: jest.fn(() => new Promise(() => undefined)) };
    services.settingsService = { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' };
    services.cdr = { markForCheck: jest.fn() };
    services.submitIdempotencyKey = 'journal-entry-key';
    Object.defineProperty(component.journalEntryForm, 'invalid', { get: () => false });
    component.journalEntryForm.get('comments').setValue('Opening balance');
    component.journalEntryForm.get('comments').markAsDirty();

    component.submit();
    posted.next({ transactionId: 7 });
    expect(component.hasUnsavedChanges()).toBe(false);

    component.journalEntryForm.get('comments').setValue('Opening balance, corrected');
    expect(component.isSubmitting).toBe(true);
    expect(component.hasUnsavedChanges()).toBe(true);
  });

  it('goes back to the journal entries and says the entry waits for approval when maker-checker holds it', async () => {
    const services = component as any;
    const router = TestBed.inject(Router);
    let settle: (navigated: boolean) => void = () => undefined;
    (router.navigate as jest.Mock).mockReturnValue(new Promise<boolean>((resolve) => (settle = resolve)));
    services.accountingService = {
      createJournalEntry: jest.fn(() => of({ commandId: 12, rollbackTransaction: true }))
    };
    services.router = router;
    services.settingsService = { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' };
    services.cdr = { markForCheck: jest.fn() };
    services.submitIdempotencyKey = 'journal-entry-key';
    Object.defineProperty(component.journalEntryForm, 'invalid', { get: () => false });

    component.submit();

    expect(router.navigate).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledWith(['../'], { relativeTo: TestBed.inject(ActivatedRoute) });
    expect(TestBed.inject(AlertService).alert).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'Pending Approval' })
    );
    // Locked while the redirect runs, so a second click cannot send another POST.
    expect(component.isSubmitting).toBe(true);

    settle(false);
    await Promise.resolve();
    expect(component.isSubmitting).toBe(false);
  });
});

describe('CreateJournalEntryComponent openNextStepDialog', () => {
  function setupDialog(result: { nextStep: boolean } | undefined) {
    const wizard = { showCreateJournalEntries: true, showCharges: false };
    const router = { navigate: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              offices: [],
              currencies: { selectedCurrencyOptions: [] },
              paymentTypes: [],
              glAccounts: [],
              globalConfig: { enabled: false }
            })
          }
        },
        { provide: Router, useValue: router },
        { provide: AccountingService, useValue: {} },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 0, 1) } },
        { provide: Dates, useValue: {} },
        { provide: MatDialog, useValue: { open: jest.fn(() => ({ afterClosed: () => of(result) })) } },
        { provide: ConfigurationWizardService, useValue: wizard },
        { provide: PopoverService, useValue: {} },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new CreateJournalEntryComponent());
    return { component, router, wizard };
  }

  it('does nothing when the next step dialog is dismissed with undefined', fakeAsync(() => {
    const { component, router, wizard } = setupDialog(undefined);

    expect(() => {
      component.openNextStepDialog();
      tick();
    }).not.toThrow();
    expect(router.navigate).not.toHaveBeenCalled();
    expect(wizard.showCreateJournalEntries).toBe(true);
    expect(wizard.showCharges).toBe(false);
  }));

  it('advances to products when nextStep is true', () => {
    const { component, router, wizard } = setupDialog({ nextStep: true });

    component.openNextStepDialog();

    expect(wizard.showCreateJournalEntries).toBe(false);
    expect(wizard.showCharges).toBe(true);
    expect(router.navigate).toHaveBeenCalledWith(['/products']);
  });

  it('navigates home when nextStep is false', () => {
    const { component, router, wizard } = setupDialog({ nextStep: false });

    component.openNextStepDialog();

    expect(wizard.showCreateJournalEntries).toBe(false);
    expect(router.navigate).toHaveBeenCalledWith(['/home']);
  });
});
