/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, output } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl } from '@angular/forms';
import { GeoService, GeoPlace, GeoPostalCode } from 'app/shared/geo/geo.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap, timer } from 'rxjs';

@Component({
  selector: 'mifosx-legal-figure-geo',
  imports: [...STANDALONE_SHARED_IMPORTS],
  template: `
    <mat-form-field appearance="outline">
      <mat-label>{{ 'labels.inputs.Postal Code' | translate }}</mat-label>
      <input matInput [formControl]="postalCode" inputmode="numeric" maxlength="5" autocomplete="off" />
    </mat-form-field>
    <mat-form-field appearance="outline">
      <mat-label>{{ (mode() === 'city' ? 'labels.geo.city' : 'labels.geo.settlement') | translate }}</mat-label>
      <mat-select required [disabled]="!options().length" [value]="selected()" (selectionChange)="select($event.value)">
        @for (place of options(); track place.id) {
          <mat-option [value]="place.id">{{ place.name }}</mat-option>
        }
      </mat-select>
    </mat-form-field>
    @if (lookup().location; as location) {
      <p>{{ location.state.name }} · {{ location.municipality.name }}</p>
    }
    @if (lookup().error) {
      <p role="status">{{ 'errors.legalFigures.geoLookup' | translate }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 208px), 1fr));
      gap: 0 16px;
    }
    p {
      grid-column: 1 / -1;
      margin: 0 0 8px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureGeoComponent {
  private readonly geo = inject(GeoService);
  readonly mode = input.required<'settlement' | 'city'>();
  readonly selected = input.required<string>();
  readonly stored = input<{ id: string; name: string } | null>(null);
  readonly selection = output<GeoPlace | null>();
  readonly postalCode = new FormControl('', { nonNullable: true });
  readonly lookup = toSignal(
    this.postalCode.valueChanges.pipe(
      distinctUntilChanged(),
      switchMap((code) =>
        /^[0-9]{5}$/.test(code)
          ? timer(250).pipe(
              switchMap(() => this.geo.lookupPostalCode('MX', code)),
              map((location: GeoPostalCode) => ({ location, error: false })),
              catchError(() => of({ location: null, error: true })),
              startWith({ location: null, error: false })
            )
          : of({ location: null, error: false })
      )
    ),
    { initialValue: { location: null, error: false } }
  );

  constructor() {
    this.postalCode.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.selection.emit(null));
  }

  select(id: string) {
    this.selection.emit(this.options().find((place) => place.id === id) ?? null);
  }

  options() {
    const location = this.lookup().location;
    const choices: GeoPlace[] = (this.mode() === 'city' ? location?.cities : location?.settlements) ?? [];
    const stored = this.stored();
    return stored && !choices.some(({ id }) => id === stored.id) ? [
          stored,
          ...choices
        ] : choices;
  }
}
