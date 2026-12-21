/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { LangChangeEvent, TranslateService } from '@ngx-translate/core';
import { Subject, Subscription } from 'rxjs';
import { TranslatePipe } from './translate.pipe';

describe('TranslatePipe', () => {
  let pipe: TranslatePipe;
  let onLangChange$: Subject<LangChangeEvent>;
  let mockTranslateService: {
    onLangChange: Subject<LangChangeEvent>;
    instant: jest.Mock<string, [string]>;
  };

  beforeEach(() => {
    onLangChange$ = new Subject<LangChangeEvent>();
    mockTranslateService = {
      onLangChange: onLangChange$,
      instant: jest.fn((key: string) => `translated:${key}`)
    };

    TestBed.configureTestingModule({
      providers: [
        TranslatePipe,
        { provide: TranslateService, useValue: mockTranslateService }
      ]
    });

    pipe = TestBed.inject(TranslatePipe);
  });

  afterEach(() => {
    pipe.ngOnDestroy();
    onLangChange$.complete();
  });

  it('should create an instance and subscribe to onLangChange', () => {
    expect(pipe).toBeTruthy();
    expect(onLangChange$.observed).toBe(true);
  });

  describe('transform with default prefix', () => {
    it.each<[
        string,
        string,
        string
      ]>([
      [
        'Active',
        'catalogs',
        'labels.catalogs.Active'
      ],
      [
        'Submit',
        'buttons',
        'labels.buttons.Submit'
      ],
      [
        'Client Name',
        'inputs',
        'labels.inputs.Client Name'
      ]
    ])('should translate "%s" in group "%s" using key "%s"', (value, group, expectedKey) => {
      const result = pipe.transform(value, group);

      expect(mockTranslateService.instant).toHaveBeenCalledWith(expectedKey);
      expect(result).toBe(`translated:${expectedKey}`);
    });
  });

  describe('transform with custom prefix', () => {
    it.each<[
        string,
        string,
        string,
        string
      ]>([
      [
        'Welcome',
        'headings',
        'custom',
        'custom.headings.Welcome'
      ],
      [
        'NotFound',
        'errors',
        'messages',
        'messages.errors.NotFound'
      ],
      [
        'Save',
        'actions',
        'toolbar',
        'toolbar.actions.Save'
      ]
    ])('should translate "%s" in group "%s" with prefix "%s" using key "%s"', (value, group, prefix, expectedKey) => {
      const result = pipe.transform(value, group, prefix);

      expect(mockTranslateService.instant).toHaveBeenCalledWith(expectedKey);
      expect(result).toBe(`translated:${expectedKey}`);
    });
  });

  describe('falsy attribute values', () => {
    it.each<[
        string,
        string | number | boolean | null | undefined
      ]>([
      [
        'empty string',
        ''
      ],
      [
        'null',
        null
      ],
      [
        'undefined',
        undefined
      ],
      [
        'numeric zero',
        0
      ],
      [
        'boolean false',
        false
      ]
    ])('should return %s as-is without calling TranslateService.instant', (_label, falsyValue) => {
      const result = pipe.transform(falsyValue, 'inputs');

      expect(result).toBe(falsyValue);
      expect(mockTranslateService.instant).not.toHaveBeenCalled();
    });
  });

  describe('language change subscription and lifecycle cleanup', () => {
    it('should handle onLangChange emissions while subscribed', () => {
      expect(() => onLangChange$.next({ lang: 'es', translations: {} })).not.toThrow();
      expect(onLangChange$.observed).toBe(true);
    });

    it('should unsubscribe from onLangChange on ngOnDestroy', () => {
      expect(onLangChange$.observed).toBe(true);

      pipe.ngOnDestroy();

      expect(onLangChange$.observed).toBe(false);
    });

    it('should safely handle repeated ngOnDestroy calls', () => {
      pipe.ngOnDestroy();

      expect(() => pipe.ngOnDestroy()).not.toThrow();
      expect(onLangChange$.observed).toBe(false);
    });

    it('should safely handle ngOnDestroy when subscription is absent', () => {
      const pipeWithInternalState = pipe as unknown as { onLangChange?: Subscription };
      pipeWithInternalState.onLangChange?.unsubscribe();
      pipeWithInternalState.onLangChange = undefined;

      expect(() => pipe.ngOnDestroy()).not.toThrow();
    });
  });
});
