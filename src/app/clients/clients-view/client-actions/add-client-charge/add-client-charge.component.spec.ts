/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { Observable, of, Subject, throwError } from 'rxjs';
import { AddClientChargeComponent } from './add-client-charge.component';
import { ClientsService } from 'app/clients/clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ClientActionNotifierService } from '../client-action-notifier.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

describe('AddClientChargeComponent', () => {
  let component: AddClientChargeComponent;
  let fixture: ComponentFixture<AddClientChargeComponent>;

  let clientsService: jest.Mocked<ClientsService>;
  let settingsService: SettingsService;
  let dates: jest.Mocked<Dates>;
  let notifier: jest.Mocked<ClientActionNotifierService>;

  const clientId = '456';

  const setup = async () => {
    clientsService = {
      createClientCharge: jest.fn(() => of({})),
      getChargeAndTemplate: jest.fn(() =>
        of({
          chargeTimeType: { id: 1, value: 'Specified due date' },
          chargeCalculationType: { id: 1 },
          amount: 100,
          feeInterval: null
        })
      )
    } as any;

    settingsService = {
      language: { code: 'en' },
      dateFormat: 'dd MMMM yyyy',
      maxFutureDate: new Date(2030, 0, 1)
    } as any;

    dates = {
      // Only a date picked in the form can be formatted; text means it was formatted before.
      formatDate: jest.fn((date: unknown) => (date instanceof Date ? '20 March 2026' : 'formatted twice'))
    } as any;

    notifier = { notifyAndNavigate: jest.fn(), notify: jest.fn() } as any;

    await TestBed.configureTestingModule({
      imports: [
        AddClientChargeComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ clientActionData: { chargeOptions: [] } }),
            parent: { snapshot: { params: { clientId } } }
          }
        },
        { provide: ClientsService, useValue: clientsService },
        { provide: SettingsService, useValue: settingsService },
        { provide: Dates, useValue: dates },
        { provide: ClientActionNotifierService, useValue: notifier },
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AddClientChargeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  beforeEach(setup);

  it('should initialize correctly', () => {
    expect(component.clientId).toBe(clientId);
    expect(component.clientChargeForm).toBeDefined();
  });

  it('should notify and navigate after successful submission', () => {
    component.chargeDetails = { dueDateNotRequired: true, chargeTimeTypeAnnualOrMonth: false };
    component.clientChargeForm.patchValue({ chargeId: 1, amount: 100 });

    component.submit();

    expect(notifier.notifyAndNavigate).toHaveBeenCalledWith(
      'clients.actions.addCharge.success',
      TestBed.inject(ActivatedRoute),
      expect.anything()
    );
  });

  it('should not notify and navigate if API call fails', () => {
    clientsService.createClientCharge.mockReturnValueOnce(throwError(() => new Error('API error')));
    component.chargeDetails = { dueDateNotRequired: true, chargeTimeTypeAnnualOrMonth: false };
    component.clientChargeForm.patchValue({ chargeId: 1, amount: 100 });

    component.submit();

    expect(notifier.notifyAndNavigate).not.toHaveBeenCalled();
  });

  it('should apply only the latest charge template when the charge changes quickly', () => {
    const firstTemplate = new Subject<any>();
    const secondTemplate = new Subject<any>();
    clientsService.getChargeAndTemplate.mockReturnValueOnce(firstTemplate).mockReturnValueOnce(secondTemplate);

    component.clientChargeForm.controls.chargeId.setValue(1);
    component.clientChargeForm.controls.chargeId.setValue(2);
    secondTemplate.next({
      chargeTimeType: { id: 2, value: 'Specified due date' },
      chargeCalculationType: { id: 1 },
      amount: 200,
      feeInterval: null
    });
    firstTemplate.next({
      chargeTimeType: { id: 2, value: 'Specified due date' },
      chargeCalculationType: { id: 1 },
      amount: 100,
      feeInterval: null
    });

    expect(component.clientChargeForm.controls.amount.value).toBe(200);
    expect(component.chargeDetails.amount).toBe(200);
  });

  it('should keep loading charge templates after a failed lookup', () => {
    clientsService.getChargeAndTemplate.mockReturnValueOnce(throwError(() => new Error('API error')));

    component.clientChargeForm.controls.chargeId.setValue(1);
    component.clientChargeForm.controls.chargeId.setValue(2);

    expect(clientsService.getChargeAndTemplate).toHaveBeenCalledTimes(2);
    expect(component.clientChargeForm.controls.amount.value).toBe(100);
  });

  describe('Submit', () => {
    const submitButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');

    const amountInput = (): HTMLInputElement | null =>
      fixture.nativeElement.querySelector('input[formControlName="amount"]');

    /** Picks another charge, with its details still on their way (or failing). */
    const pickOtherCharge = (details: Observable<any>) => {
      clientsService.getChargeAndTemplate.mockReturnValueOnce(details);
      component.clientChargeForm.controls.chargeId.setValue(2);
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    };

    beforeEach(() => {
      component.clientChargeForm.patchValue({ chargeId: 1 });
      component.clientChargeForm.patchValue({ dueDate: new Date(2026, 2, 20) });
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    });

    it('waits for the details of a newly picked charge before it can be submitted', () => {
      const details = new Subject<any>();
      pickOtherCharge(details);

      // The first charge's amount is not sent with the second charge.
      submitButton().click();
      component.submit();
      expect(clientsService.createClientCharge).not.toHaveBeenCalled();
      expect(submitButton().disabled).toBe(true);
      expect(amountInput()).toBeNull();

      details.next({
        chargeTimeType: { id: 2, value: 'Specified due date' },
        chargeCalculationType: { id: 1 },
        amount: 250,
        feeInterval: null
      });
      fixture.detectChanges();
      expect(amountInput().value).toBe('250');
      submitButton().click();

      expect(clientsService.createClientCharge).toHaveBeenCalledTimes(1);
      expect(clientsService.createClientCharge).toHaveBeenCalledWith(
        clientId,
        expect.objectContaining({ chargeId: 2, amount: 250, dueDate: '20 March 2026' })
      );
    });

    it('does not submit a newly picked charge whose details failed to load', () => {
      pickOtherCharge(throwError(() => new Error('API error')));

      submitButton().click();
      component.submit();
      expect(clientsService.createClientCharge).not.toHaveBeenCalled();
      expect(submitButton().disabled).toBe(true);
      expect(amountInput()).toBeNull();
    });

    it('adds the charge once when Submit is clicked again before Fineract answers', () => {
      const added = new Subject<any>();
      clientsService.createClientCharge.mockReturnValue(added as any);

      submitButton().click();
      submitButton().click();
      fixture.detectChanges();

      expect(clientsService.createClientCharge).toHaveBeenCalledTimes(1);
      expect(submitButton().disabled).toBe(true);

      added.next({});

      expect(notifier.notifyAndNavigate).toHaveBeenCalledTimes(1);
    });

    it('lets the user submit the same charge again after Fineract refuses it', () => {
      const refused = new Subject<any>();
      clientsService.createClientCharge.mockReturnValueOnce(refused as any);

      submitButton().click();
      refused.error(new Error('Refused'));
      fixture.detectChanges();
      expect(submitButton().disabled).toBe(false);

      submitButton().click();

      expect(clientsService.createClientCharge).toHaveBeenCalledTimes(2);
      const [
        first,
        second
      ] = clientsService.createClientCharge.mock.calls.map(
        ([
          ,
          charge
        ]) => charge
      );
      expect(second).toEqual(first);
      expect(second.dueDate).toBe('20 March 2026');
      expect(notifier.notify).toHaveBeenCalledWith('clients.actions.addCharge.failure');
    });

    it('keeps Submit usable when the charge details have not loaded yet', () => {
      const details = component.chargeDetails;
      // The charge template request failed, so the details are missing and nothing can be sent yet.
      component.chargeDetails = undefined;

      component.submit();
      expect(clientsService.createClientCharge).not.toHaveBeenCalled();
      expect(component.isSubmitting).toBe(false);

      component.chargeDetails = details;
      submitButton().click();

      expect(clientsService.createClientCharge).toHaveBeenCalledTimes(1);
    });

    it('adds and renders the feeInterval control for Monthly Fee charges', () => {
      pickOtherCharge(
        of({
          chargeTimeType: { id: 7, value: 'Monthly Fee' },
          chargeCalculationType: { id: 1 },
          amount: 50,
          feeInterval: 2
        })
      );

      expect(component.clientChargeForm.contains('feeInterval')).toBe(true);
      expect(component.clientChargeForm.get('feeInterval')?.value).toBe(2);
      const feeIntervalInput: HTMLInputElement | null = fixture.nativeElement.querySelector(
        'input[formControlName="feeInterval"]'
      );
      expect(feeIntervalInput).not.toBeNull();
      expect(feeIntervalInput?.value).toBe('2');

      pickOtherCharge(
        of({
          chargeTimeType: { id: 7, value: 'Monthly Fee' },
          chargeCalculationType: { id: 1 },
          amount: 60,
          feeInterval: 6
        })
      );
      expect(component.clientChargeForm.get('feeInterval')?.value).toBe(6);
      expect(fixture.nativeElement.querySelector('input[formControlName="feeInterval"]')?.value).toBe('6');

      const feeIntervalControl = component.clientChargeForm.get('feeInterval');
      feeIntervalControl?.setValue('abc');
      expect(feeIntervalControl?.hasError('pattern')).toBe(true);
      feeIntervalControl?.setValue('1.5');
      expect(feeIntervalControl?.hasError('pattern')).toBe(true);
      feeIntervalControl?.setValue('13');
      expect(feeIntervalControl?.hasError('max')).toBe(true);
      feeIntervalControl?.setValue('2');
      expect(feeIntervalControl?.valid).toBe(true);

      pickOtherCharge(
        of({
          chargeTimeType: { id: 2, value: 'Specified due date' },
          chargeCalculationType: { id: 1 },
          amount: 250
        })
      );
      expect(component.clientChargeForm.contains('feeInterval')).toBe(false);
      expect(fixture.nativeElement.querySelector('input[formControlName="feeInterval"]')).toBeNull();
    });
  });
});
