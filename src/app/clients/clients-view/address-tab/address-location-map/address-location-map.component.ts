/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  Output,
  EventEmitter,
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  ViewChild
} from '@angular/core';
import * as L from 'leaflet';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { getCoordinatePair } from 'app/clients/utils/address-coordinate.util';
import { ADDRESS_LOCATION_MAP_TILE_ATTRIBUTION, ADDRESS_LOCATION_MAP_TILE_URL } from './address-location-map.constants';

/**
 * Customer address location map.
 */
@Component({
  selector: 'mifosx-address-location-map',
  templateUrl: './address-location-map.component.html',
  styleUrls: ['./address-location-map.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AddressLocationMapComponent implements AfterViewInit, OnChanges, OnDestroy {
  private changeDetectorRef = inject(ChangeDetectorRef);

  @Input() selectable = false;
  @Output() locationSelected = new EventEmitter<{ latitude: number; longitude: number }>();
  @Input() compact = false;
  @Input() latitude: string | number | null | undefined;
  @Input() longitude: string | number | null | undefined;

  @ViewChild('mapContainer')
  set mapContainer(container: ElementRef<HTMLElement> | undefined) {
    this.mapContainerElement = container;
    this.observeMapContainer(container);
    this.updateMap();
  }

  private readonly zoom = 15;
  private map: L.Map | null = null;
  private marker: L.Marker | null = null;
  private mapContainerElement?: ElementRef<HTMLElement>;
  private resizeObserver: ResizeObserver | null = null;
  private resizeTimeouts: ReturnType<typeof setTimeout>[] = [];
  tileLoadFailed = false;

  private readonly markerIcon = L.icon({
    iconRetinaUrl: 'assets/leaflet/marker-icon-2x.png',
    iconUrl: 'assets/leaflet/marker-icon.png',
    shadowUrl: 'assets/leaflet/marker-shadow.png',
    iconSize: [
      25,
      41
    ],
    iconAnchor: [
      12,
      41
    ],
    popupAnchor: [
      1,
      -34
    ],
    shadowSize: [
      41,
      41
    ]
  });

  ngAfterViewInit(): void {
    this.updateMap();
  }

  ngOnChanges(): void {
    this.updateMap();
  }

  ngOnDestroy(): void {
    this.destroyMap();
    this.disconnectResizeObserver();
  }

  get hasValidCoordinates(): boolean {
    return this.selectable || this.getCoordinatePair() !== null;
  }

  refresh(): void {
    if (!this.map) {
      this.updateMap();
      return;
    }

    this.scheduleResize();
  }

  private updateMap(): void {
    const coordinates = this.getCoordinatePair();
    if (!coordinates && !this.selectable) {
      this.destroyMap();
      return;
    }

    if (!this.mapContainerElement) {
      return;
    }

    if (!this.map) {
      this.tileLoadFailed = false;
      this.map = L.map(this.mapContainerElement.nativeElement).setView(
        coordinates ?? [
          0,
          0
        ],
        coordinates ? this.zoom : 2
      );
      if (this.selectable)
        this.map.on('click', ({ latlng }: L.LeafletMouseEvent) =>
          this.locationSelected.emit({ latitude: +latlng.lat.toFixed(7), longitude: +latlng.wrap().lng.toFixed(7) })
        );
      L.tileLayer(ADDRESS_LOCATION_MAP_TILE_URL, {
        attribution: ADDRESS_LOCATION_MAP_TILE_ATTRIBUTION
      })
        .on('tileerror', () => {
          this.tileLoadFailed = true;
          this.changeDetectorRef.markForCheck();
        })
        .addTo(this.map);
    }
    if (!coordinates) {
      this.marker?.remove();
      this.marker = null;
      return;
    }
    this.map.setView(coordinates, this.zoom);
    if (this.marker) this.marker.setLatLng(coordinates);
    else this.marker = L.marker(coordinates, { icon: this.markerIcon }).addTo(this.map);

    this.refresh();
  }

  private observeMapContainer(container: ElementRef<HTMLElement> | undefined): void {
    this.disconnectResizeObserver();

    if (!container || typeof ResizeObserver === 'undefined') {
      return;
    }

    this.resizeObserver = new ResizeObserver(() => this.refresh());
    this.resizeObserver.observe(container.nativeElement);
  }

  private scheduleResize(): void {
    this.clearResizeTimeouts();

    [
      0,
      250
    ].forEach((delay) => {
      const resizeTimeout = setTimeout(() => {
        this.map?.invalidateSize();
        this.resizeTimeouts = this.resizeTimeouts.filter((timeout) => timeout !== resizeTimeout);
      }, delay);
      this.resizeTimeouts.push(resizeTimeout);
    });
  }

  private getCoordinatePair(): L.LatLngTuple | null {
    return getCoordinatePair(this.latitude, this.longitude);
  }

  private destroyMap(): void {
    this.clearResizeTimeouts();
    this.marker = null;
    this.map?.remove();
    this.map = null;
    this.tileLoadFailed = false;
  }

  private clearResizeTimeouts(): void {
    this.resizeTimeouts.forEach((resizeTimeout) => clearTimeout(resizeTimeout));
    this.resizeTimeouts = [];
  }

  private disconnectResizeObserver(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }
}
