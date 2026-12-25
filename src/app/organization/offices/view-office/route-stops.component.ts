/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { effect, Component, inject, signal, DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { hasCoordinatePrecision } from '../office-coordinate';
import { parseCoordinate, CoordinateType } from 'app/clients/utils/address-coordinate.util';
import { AbstractControl, FormBuilder, Validators } from '@angular/forms';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { AddressLocationMapComponent } from 'app/clients/clients-view/address-tab/address-location-map/address-location-map.component';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../../organization.service';
import { ViewOfficeComponent } from './view-office.component';
import { branchError, Stop } from '../branch';
import { EMPTY, Observable, catchError, tap, finalize, Subscription, switchMap, of } from 'rxjs';
function stopCoordinate(type: CoordinateType) {
  return ({ value }: AbstractControl) =>
    value == null || value === '' || (parseCoordinate(value, type) !== null && hasCoordinatePrecision(value))
      ? null
      : { coordinate: true };
}
export const days = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY'
];
export function overlaps(a: Stop, b: Stop) {
  return (
    a !== b &&
    a.active &&
    b.active &&
    a.weekday === b.weekday &&
    a.arrivalTime < b.departureTime &&
    b.arrivalTime < a.departureTime
  );
}

@Component({
  selector: 'mifosx-route-stops',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckboxModule,
    AddressLocationMapComponent
  ],
  templateUrl: './route-stops.component.html'
})
export class RouteStopsComponent {
  view = inject(ViewOfficeComponent);
  private api = inject(OrganizationService);
  private readonly approval = inject(PendingApprovalService);
  private destroy = inject(DestroyRef);
  get officeId() {
    return this.view.officeData.id;
  }

  days = days;
  stops = signal<Stop[]>([]);
  private readonly createAttempts = new Map<string, string>();
  private pending?: Subscription;
  unavailable = signal(false);
  busy = signal(false);
  error = signal('');
  editing = false;
  stopId?: number;
  deleting?: number;
  form;
  constructor() {
    const builder = inject(FormBuilder);
    effect((onCleanup) => {
      onCleanup(() => this.pending?.unsubscribe());
      const p = this.view.profile();
      if (p?.officeType === 'MOBILE') this.load(p.officeId);
    });
    this.form = builder.nonNullable.group(
      {
        stopName: [
          '',
          [
            Validators.required,
            (control: AbstractControl) => {
              const name = String(control.value ?? '').trim();
              return name && Array.from(name).length <= 255 ? null : { stopName: true };
            }
          ]
        ],
        address: '',
        latitude: builder.control<number | string | null>(null, stopCoordinate('latitude')),
        longitude: builder.control<number | string | null>(null, stopCoordinate('longitude')),
        weekday: [
          'MONDAY',
          Validators.required
        ],
        arrivalTime: [
          '',
          Validators.required
        ],
        departureTime: [
          '',
          Validators.required
        ],
        active: true
      },
      {
        validators: (group) => {
          const { address, latitude, longitude, arrivalTime, departureTime } = group.value;
          const missingLat = latitude == null || latitude === '';
          const missingLng = longitude == null || longitude === '';
          if (missingLat !== missingLng || (missingLat && !address?.trim())) return { location: true };
          return departureTime && arrivalTime >= departureTime ? { time: true } : null;
        }
      }
    );
  }

  load(id: number, mutation: Observable<unknown> = of(null)) {
    this.pending?.unsubscribe();
    this.error.set('');
    this.busy.set(true);
    this.unavailable.set(false);
    this.pending = mutation
      .pipe(
        switchMap((response) => {
          this.editing = false;
          this.deleting = undefined;
          if (this.approval.handle(response)) return EMPTY;
          this.stops.set([]);
          return this.api.getMobileStops(id);
        }),
        takeUntilDestroyed(this.destroy),
        finalize(() => this.busy.set(false))
      )
      .subscribe({
        next: (list) =>
          this.stops.set(
            [...list].sort(
              (a, b) => days.indexOf(a.weekday) - days.indexOf(b.weekday) || a.arrivalTime.localeCompare(b.arrivalTime)
            )
          ),
        error: (e) => {
          const message = branchError(e);
          this.error.set(message);
          this.unavailable.set(message === 'branch.unavailable');
        }
      });
  }

  conflict(stop: Stop) {
    return this.stops().some((other) => overlaps(stop, other));
  }

  edit(stop?: Stop) {
    this.editing = true;
    this.stopId = stop?.id;
    this.form.reset();
    if (stop) this.form.patchValue(stop);
  }

  save() {
    if (this.form.invalid || this.busy() || this.unavailable()) return;
    const { latitude, longitude, stopName, ...values } = this.form.getRawValue();
    const data: Stop = {
      ...values,
      stopName: stopName.trim(),
      latitude: parseCoordinate(latitude, 'latitude'),
      longitude: parseCoordinate(longitude, 'longitude')
    };
    const id = this.officeId;
    if (this.stopId) {
      this.load(id, this.api.updateMobileStop(id, this.stopId, data));
      return;
    }
    const body = JSON.stringify([
      id,
      data
    ]);
    let key = this.createAttempts.get(body);
    if (!key) {
      key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join(
        ''
      );
      this.createAttempts.set(body, key);
    }
    this.load(
      id,
      this.api.createMobileStop(id, data, key).pipe(
        tap(() => this.createAttempts.delete(body)),
        catchError((error) => {
          if (error?.status >= 400 && error.status < 500 && error.status !== 408) {
            this.createAttempts.delete(body);
            throw error;
          }
          // A lost response may hide a committed write. Refresh the list before allowing another create.
          this.error.set(branchError(error));
          return of(null);
        })
      )
    );
  }

  remove(id: number) {
    if (this.busy() || this.unavailable()) return;
    this.load(this.officeId, this.api.deleteMobileStop(this.officeId, id));
  }
}
