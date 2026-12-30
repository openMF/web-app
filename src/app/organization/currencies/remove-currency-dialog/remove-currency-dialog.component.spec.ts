/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { UsageKind, buildUsageIndex, emptyUsage } from '../currency-presentation';
import {
  NAMES_SHOWN_PER_KIND,
  RemoveCurrencyDialogComponent,
  RemoveCurrencyDialogData
} from './remove-currency-dialog.component';

describe('RemoveCurrencyDialogComponent', () => {
  let fixture: ComponentFixture<RemoveCurrencyDialogComponent>;

  const usd = { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$' };

  function create(data: Partial<RemoveCurrencyDialogData>): HTMLElement {
    TestBed.configureTestingModule({
      imports: [
        RemoveCurrencyDialogComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            currency: usd,
            name: 'US Dollar',
            symbol: '$',
            usage: signal(emptyUsage('USD')),
            failedKinds: signal([]),
            loading: signal(false),
            ...data
          }
        },
        { provide: MatDialogRef, useValue: { close: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(RemoveCurrencyDialogComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('says when nothing uses the currency', () => {
    const element = create({});
    expect(element.querySelector('.remove-unused')).not.toBeNull();
    expect(element.querySelector('.remove-usage')).toBeNull();
  });

  it('lists what still uses the currency, a few names per kind', () => {
    const usage = buildUsageIndex([
      {
        kind: 'LOAN',
        records: [
          1,
          2,
          3,
          4,
          5
        ].map((id) => ({ id, name: `Loan ${id}`, currency: { code: 'USD' } }))
      },
      { kind: 'CHARGE', records: [{ id: 9, name: 'Fee', currency: { code: 'USD' } }] }
    ]).get('USD')!;
    const element = create({ usage: signal(usage) });

    const kinds = element.querySelectorAll('.remove-kind');
    expect(kinds.length).toBe(2);
    expect(kinds[0].textContent).toContain('Loan 1, Loan 2, Loan 3');
    expect(kinds[0].textContent).toContain(`+${5 - NAMES_SHOWN_PER_KIND}`);
    expect(kinds[1].textContent).toContain('Fee');
    expect(element.querySelector('.remove-usage-total')?.textContent?.trim()).toBe('6');
    expect(element.querySelector('.remove-unused')).toBeNull();
  });

  it('names the lists that could not be read instead of claiming the currency is unused', () => {
    const element = create({ failedKinds: signal<UsageKind[]>(['CHARGE']) });
    expect(element.querySelector('.remove-unknown')).not.toBeNull();
    expect(element.querySelector('.remove-unused')).toBeNull();
  });

  it('claims nothing while the usage loads, then shows it', () => {
    const usage = signal(emptyUsage('USD'));
    const loading = signal(true);
    const element = create({ usage, loading });
    const confirm = element.querySelector<HTMLButtonElement>('button[color="warn"]')!;
    expect(element.querySelector('.usage-bar-loading')).not.toBeNull();
    expect(element.querySelector('.remove-unused')).toBeNull();
    expect(confirm.disabled).toBe(true);

    usage.set(
      buildUsageIndex([{ kind: 'CHARGE', records: [{ id: 9, name: 'Fee', currency: { code: 'USD' } }] }]).get('USD')!
    );
    loading.set(false);
    fixture.detectChanges();

    expect(element.querySelector('.remove-usage-total')?.textContent?.trim()).toBe('1');
    expect(element.querySelector('.remove-kind')?.textContent).toContain('Fee');
    expect(confirm.disabled).toBe(false);
  });

  it('confirms with a result the caller can read', () => {
    const element = create({});
    element.querySelector<HTMLButtonElement>('button[color="warn"]')!.click();
    expect(TestBed.inject(MatDialogRef).close).toHaveBeenCalledWith({ remove: true });
  });
});
