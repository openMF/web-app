/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { CentersService } from 'app/centers/centers.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { CloseCenterComponent } from './close-center.component';

describe('CloseCenterComponent', () => {
  it('shows the closure reasons that the center actions resolver loaded', () => {
    const closureReasons = [{ id: 64, name: 'Moved away' }];
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: CentersService, useValue: {} },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 11, 3) } },
        { provide: Dates, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ centersActionData: { closureReasons } }),
            parent: { snapshot: { params: { centerId: '31' } } }
          }
        },
        { provide: Router, useValue: {} }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new CloseCenterComponent());

    expect(component.closureData).toEqual(closureReasons);
  });
});
