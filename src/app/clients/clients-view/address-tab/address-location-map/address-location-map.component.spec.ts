/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import * as L from 'leaflet';

import { AddressLocationMapComponent } from './address-location-map.component';

const mockMapClick = jest.fn();
const mockMapRemove = jest.fn();
const mockMapSetView = jest.fn().mockReturnThis();
const mockMapInvalidateSize = jest.fn();
const mockMarkerSetLatLng = jest.fn();
const mockTileLayerAddTo = jest.fn().mockReturnThis();
let mockTileErrorHandler: (() => void) | undefined;
const mockResizeObserve = jest.fn();
const mockResizeDisconnect = jest.fn();
let mockResizeCallback: ResizeObserverCallback | undefined;
const mockTileLayerOn = jest.fn().mockImplementation((_event: string, handler: () => void) => {
  mockTileErrorHandler = handler;
  return {
    addTo: mockTileLayerAddTo,
    on: mockTileLayerOn
  };
});
const mockMarkerAddTo = jest.fn().mockReturnThis();

jest.mock('leaflet', () => ({
  icon: jest.fn(() => ({})),
  map: jest.fn(() => ({
    on: mockMapClick,
    setView: mockMapSetView,
    invalidateSize: mockMapInvalidateSize,
    remove: mockMapRemove
  })),
  tileLayer: jest.fn(() => ({
    addTo: mockTileLayerAddTo,
    on: mockTileLayerOn
  })),
  marker: jest.fn(() => ({
    addTo: mockMarkerAddTo,
    setLatLng: mockMarkerSetLatLng
  }))
}));

describe('AddressLocationMapComponent', () => {
  let component: AddressLocationMapComponent;
  let fixture: ComponentFixture<AddressLocationMapComponent>;
  let originalResizeObserver: typeof ResizeObserver | undefined;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockTileErrorHandler = undefined;
    mockResizeCallback = undefined;
    originalResizeObserver = globalThis.ResizeObserver;
    globalThis.ResizeObserver = jest.fn().mockImplementation((callback: ResizeObserverCallback) => {
      mockResizeCallback = callback;
      return {
        observe: mockResizeObserve,
        disconnect: mockResizeDisconnect
      };
    }) as unknown as typeof ResizeObserver;

    await TestBed.configureTestingModule({
      imports: [
        AddressLocationMapComponent,
        TranslateModule.forRoot()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AddressLocationMapComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver as typeof ResizeObserver;
    jest.useRealTimers();
  });

  it('should initialize a map for valid coordinates', () => {
    component.latitude = 12.9716;
    component.longitude = 77.5946;

    fixture.detectChanges();

    expect(mockMapClick).not.toHaveBeenCalled();
    expect(L.map).toHaveBeenCalledTimes(1);
    expect(L.tileLayer).toHaveBeenCalledTimes(1);
    expect(L.marker).toHaveBeenCalledWith(
      [
        12.9716,
        77.5946
      ],
      expect.any(Object)
    );
  });

  it('should refresh map sizing after the view and dialog animations settle', () => {
    jest.useFakeTimers();
    component.latitude = 12.9716;
    component.longitude = 77.5946;

    fixture.detectChanges();
    jest.runOnlyPendingTimers();

    expect(mockMapInvalidateSize).toHaveBeenCalledTimes(2);
  });

  it('should not initialize without valid coordinates', () => {
    component.latitude = null;
    component.longitude = undefined;

    fixture.detectChanges();

    expect(L.map).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.address-location-map')).toBeNull();
  });

  it('should destroy the map instance on cleanup', () => {
    component.latitude = 12.9716;
    component.longitude = 77.5946;
    fixture.detectChanges();

    component.ngOnDestroy();

    expect(mockMapRemove).toHaveBeenCalledTimes(1);
    expect(mockResizeDisconnect).toHaveBeenCalled();
  });

  it('should refresh the map when the container size changes', () => {
    jest.useFakeTimers();
    component.latitude = 12.9716;
    component.longitude = 77.5946;

    fixture.detectChanges();

    expect(mockResizeObserve).toHaveBeenCalledWith(fixture.nativeElement.querySelector('.map-container'));

    jest.runOnlyPendingTimers();
    mockMapInvalidateSize.mockClear();
    mockResizeCallback?.([] as ResizeObserverEntry[], {} as ResizeObserver);
    jest.runOnlyPendingTimers();

    expect(mockMapInvalidateSize).toHaveBeenCalledTimes(2);
  });

  it('should not initialize duplicate map instances', () => {
    component.latitude = 12.9716;
    component.longitude = 77.5946;
    fixture.detectChanges();

    fixture.componentRef.setInput('latitude', 13);
    fixture.componentRef.setInput('longitude', 78);
    fixture.detectChanges();

    expect(L.map).toHaveBeenCalledTimes(1);
    expect(mockMarkerSetLatLng).toHaveBeenCalledWith([
      13,
      78
    ]);
  });

  it('should remove an existing map when coordinates become invalid', () => {
    component.latitude = 12.9716;
    component.longitude = 77.5946;
    fixture.detectChanges();

    fixture.componentRef.setInput('latitude', '');
    fixture.componentRef.setInput('longitude', 78);
    fixture.detectChanges();

    expect(mockMapRemove).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('.address-location-map')).toBeNull();
  });

  it('should preserve zero values as valid coordinates', () => {
    component.latitude = 0;
    component.longitude = '0';

    fixture.detectChanges();

    expect(L.map).toHaveBeenCalledTimes(1);
    expect(L.marker).toHaveBeenCalledWith(
      [
        0,
        0
      ],
      expect.any(Object)
    );
  });

  it('should parse exponential zero values as valid coordinates', () => {
    component.latitude = '0E-8';
    component.longitude = '0E-8';

    fixture.detectChanges();

    expect(L.map).toHaveBeenCalledTimes(1);
    expect(L.marker).toHaveBeenCalledWith(
      [
        0,
        0
      ],
      expect.any(Object)
    );
  });

  it('should not initialize for out-of-range coordinates', () => {
    component.latitude = 91;
    component.longitude = 181;

    fixture.detectChanges();

    expect(L.map).not.toHaveBeenCalled();
  });

  it('should show a compact tile loading failure message', () => {
    component.latitude = 12.9716;
    component.longitude = 77.5946;
    fixture.detectChanges();

    mockTileErrorHandler?.();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('labels.text.Map tiles unavailable');
  });
  it('cancels pending dimension refreshes and disconnects observers on destruction', () => {
    jest.useFakeTimers();
    fixture.componentRef.setInput('latitude', '28.6139123456789');
    fixture.componentRef.setInput('longitude', '-77.2090123456789');
    fixture.detectChanges();
    mockMapInvalidateSize.mockClear();
    fixture.destroy();
    jest.runOnlyPendingTimers();
    expect(mockMapInvalidateSize).not.toHaveBeenCalled();
    expect(mockResizeDisconnect).toHaveBeenCalled();
    expect(mockMapRemove).toHaveBeenCalledTimes(1);
  });

  it('names the interactive map region accessibly', () => {
    fixture.componentRef.setInput('latitude', 0);
    fixture.componentRef.setInput('longitude', 0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="region"]').getAttribute('aria-label')).toBe(
      'labels.heading.Location Map'
    );
  });
  it('selects a stop on a blank map only when explicitly enabled', () => {
    component.selectable = true;
    const receive = jest.fn();
    component.locationSelected.subscribe(receive);
    fixture.detectChanges();
    expect(L.marker).not.toHaveBeenCalled();
    const handler = mockMapClick.mock.calls[0][1] as (event: unknown) => void;
    handler({ latlng: { lat: 0, wrap: () => ({ lng: 15 }) } });
    expect(receive).toHaveBeenCalledWith({ latitude: 0, longitude: 15 });
  });
});
