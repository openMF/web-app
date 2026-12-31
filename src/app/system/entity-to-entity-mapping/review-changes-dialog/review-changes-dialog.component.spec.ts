/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { describe, expect, it } from '@jest/globals';
import { TranslateModule } from '@ngx-translate/core';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { IconsModule } from 'app/shared/icons.module';
import { AccessMap, inSaveOrder, PendingChanges, toggleChange, toOfficeRows } from '../entity-access';
import { ReviewChangesDialogComponent } from './review-changes-dialog.component';

describe('ReviewChangesDialogComponent', () => {
  const mappings = [{ fromId: 2, toId: 10 }];

  function open(changes: PendingChanges) {
    TestBed.configureTestingModule({
      imports: [
        ReviewChangesDialogComponent,
        IconsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [] as string[] }) } },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            changes: inSaveOrder(changes),
            rows: toOfficeRows([
              { id: 1, name: 'Head Office' },
              { id: 2, name: 'North', parentId: 1 }
            ]),
            columns: [
              { id: 10, name: 'Gold Loan' },
              { id: 11, name: 'Car Loan' },
              { id: 12, name: 'Home Loan' }
            ],
            before: new AccessMap(mappings),
            after: new AccessMap(mappings, changes)
          }
        }
      ]
    });
    const fixture = TestBed.createComponent(ReviewChangesDialogComponent);
    fixture.detectChanges();
    const texts = (selector: string) =>
      [...fixture.nativeElement.querySelectorAll(selector)].map((item: HTMLElement) =>
        item.textContent.replace(/\s+/g, ' ').trim()
      );
    return { texts };
  }

  it('should list only the changed products', () => {
    const { texts } = open(toggleChange(new Map(), 1, 12, false));

    expect(texts('.review-name')).toEqual(['Home Loan']);
    expect(texts('.review-added')).toEqual(['labels.buttons.Add Head Office']);
    expect(texts('.review-removed')).toEqual([]);
  });

  it('should warn that removing the last mapping opens the product to all the offices', () => {
    const { texts } = open(toggleChange(new Map(), 2, 10, true));

    expect(texts('.review-effect')).toEqual(['North labels.text.All Offices']);
  });

  it('should warn that the first mapping takes the product away from the other offices', () => {
    const { texts } = open(toggleChange(new Map(), 2, 11, false));

    expect(texts('.review-effect')).toEqual(['labels.text.All Offices North']);
  });

  it('should not warn when the product stays restricted', () => {
    const { texts } = open(toggleChange(new Map(), 1, 10, false));

    expect(texts('.review-effect')).toEqual([]);
  });
});
