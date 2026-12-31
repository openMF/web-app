/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { from, of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { AccountTransfersService } from '../account-transfers.service';
import { ListStandingInstructionsComponent, StandingInstructionSearch } from './list-standing-instructions.component';

describe('ListStandingInstructionsComponent', () => {
  const fromClient = { id: 2, displayName: 'Asha Rao' };
  /** Sixteen instructions, more than one page holds. */
  const instructions = Array.from({ length: 16 }, (_, index) => ({
    id: index + 1,
    fromClient,
    fromAccount: { accountNo: `source-${index + 1}` },
    fromAccountType: { value: 'Savings Account' },
    // Only the first one allows partial transfers and has run.
    ...(index === 0 && {
      allowPartialTransfer: true,
      lastRunDate: [
        2026,
        12,
        29
      ]
    })
  }));
  let requests: StandingInstructionSearch[];
  /** When set, the next request fails, as when Fineract answers with an error. */
  let failNext: boolean;

  async function render() {
    requests = [];
    failNext = false;
    // Answers like Fineract: one page of rows and the total. The answer comes later, as from the server.
    const getStandingInstructions = (search: StandingInstructionSearch) => {
      requests.push(search);
      if (failNext) {
        failNext = false;
        return from(new Promise((_, reject) => setTimeout(() => reject(new Error('Internal Server Error')))));
      }
      return from(
        Promise.resolve({
          totalFilteredRecords: instructions.length,
          pageItems: instructions.slice(search.offset, search.offset + search.limit)
        })
      );
    };
    await TestBed.configureTestingModule({
      imports: [
        ListStandingInstructionsComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        provideRouter([]),
        { provide: AccountTransfersService, useValue: { getStandingInstructions } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ standingIntructionsTemplate: { fromClient } }),
            snapshot: { queryParams: { accountType: 'fromsavings' } },
            parent: { parent: { snapshot: { params: { clientId: '2' } } } }
          }
        }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(ListStandingInstructionsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  it('lets the user page to the instructions after the first page', async () => {
    const fixture = await render();
    const table: HTMLElement = fixture.nativeElement.querySelector('table');
    expect(table.textContent).toContain('source-10 ');
    expect(table.textContent).not.toContain('source-11 ');

    fixture.componentInstance.paginator.lastPage();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(requests.at(-1)).toMatchObject({ limit: 10, offset: 10 });
    // Every page is the same search, the first one too.
    expect(requests.map((search) => search.fromAccountType)).toEqual([
      '2',
      '2'
    ]);
    expect(table.textContent).toContain('source-16 ');
  });

  it('asks Fineract for the same order on every page, so no instruction is repeated or skipped', async () => {
    const fixture = await render();
    fixture.componentInstance.paginator.lastPage();
    await fixture.whenStable();

    expect(requests).toHaveLength(2);
    for (const search of requests) {
      expect(search).toMatchObject({ orderBy: 'atsi.id', sortOrder: 'ASC' });
    }
  });

  it('goes back to the first page when the user filters', async () => {
    const fixture = await render();
    fixture.componentInstance.paginator.lastPage();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.componentInstance.paginator.pageIndex).toBe(1);

    fixture.componentInstance.filterStandingInstructions();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(requests.at(-1)).toMatchObject({ limit: 10, offset: 0 });
    expect(fixture.componentInstance.paginator.pageIndex).toBe(0);
  });

  it('pages with the filters of the last Filter click, not values typed after it', async () => {
    const fixture = await render();
    fixture.componentInstance.fromAccountId.setValue('7');

    fixture.componentInstance.paginator.lastPage();
    await fixture.whenStable();

    expect(requests.at(-1).offset).toBe(10);
    expect(requests.at(-1).fromAccountId).toBeUndefined();

    fixture.componentInstance.filterStandingInstructions();
    await fixture.whenStable();

    expect(requests.at(-1)).toMatchObject({ offset: 0, fromAccountId: '7' });
  });

  it('keeps the paginator on the rows shown when the next page fails to load', async () => {
    const fixture = await render();
    const table: HTMLElement = fixture.nativeElement.querySelector('table');
    failNext = true;

    fixture.nativeElement.querySelector('button.mat-mdc-paginator-navigation-next').click();
    fixture.detectChanges();
    expect(fixture.componentInstance.paginator.pageIndex).toBe(1);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(requests.at(-1).offset).toBe(10);
    expect(fixture.componentInstance.paginator.pageIndex).toBe(0);
    expect(table.textContent).toContain('source-1 ');
  });

  it('should show whether partial transfers are allowed and the last run date', async () => {
    const fixture = await render();
    const cells = (column: string) =>
      [...fixture.nativeElement.querySelectorAll(`td.mat-column-${column}`)].map((cell) => cell.textContent.trim());

    expect(cells('allowPartialTransfer').slice(0, 2)).toEqual([
      'labels.buttons.Yes',
      'labels.buttons.No'
    ]);
    expect(cells('lastRunDate').slice(0, 2)).toEqual([
      '29 December 2026',
      'labels.catalogs.No successful run yet'
    ]);
  });
});
