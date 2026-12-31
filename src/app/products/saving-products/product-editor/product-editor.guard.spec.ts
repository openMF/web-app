/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TranslateService } from '@ngx-translate/core';
import { productEditorGuard } from './product-editor.guard';

type MockEditor = {
  busy?: boolean;
  dirty?: boolean;
  interest?: { saving?: boolean };
};

type GuardComponent = {
  editor?: MockEditor;
  core?: { readonly dirty: boolean };
};

type GuardTarget = Parameters<typeof productEditorGuard>[0];

describe('productEditorGuard', () => {
  const route = {} as ActivatedRouteSnapshot;
  const currentState = {} as RouterStateSnapshot;
  const nextState = {} as RouterStateSnapshot;
  const discardMessage = 'Discard unsaved changes?';

  let translateInstant: jest.Mock<(key: string) => string>;
  let confirmSpy: jest.SpiedFunction<typeof window.confirm>;

  beforeEach(() => {
    translateInstant = jest.fn((key: string) => (key === 'SavingsEditor.Discard' ? discardMessage : key));
    confirmSpy = jest.spyOn(window, 'confirm').mockReturnValue(true);

    TestBed.configureTestingModule({
      providers: [
        {
          provide: TranslateService,
          useValue: { instant: translateInstant }
        }
      ]
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function runGuard(component: GuardComponent): ReturnType<typeof productEditorGuard> {
    return TestBed.runInInjectionContext(() =>
      productEditorGuard(component as unknown as GuardTarget, route, currentState, nextState)
    );
  }

  it.each<{ label: string; component: GuardComponent }>([
    {
      label: 'clean editor',
      component: { editor: { busy: true, dirty: false, interest: { saving: false } }, core: { dirty: false } }
    },
    {
      label: 'dirty editor and core',
      component: { editor: { busy: true, dirty: true, interest: { saving: false } }, core: { dirty: true } }
    }
  ])('should block navigation without prompting when editor is busy ($label)', ({ component }) => {
    expect(runGuard(component)).toBe(false);
    expect(translateInstant).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it.each<{ label: string; component: GuardComponent }>([
    {
      label: 'clean editor',
      component: { editor: { busy: false, dirty: false, interest: { saving: true } }, core: { dirty: false } }
    },
    {
      label: 'dirty editor and core',
      component: { editor: { busy: false, dirty: true, interest: { saving: true } }, core: { dirty: true } }
    }
  ])('should block navigation without prompting when interest configuration is saving ($label)', ({ component }) => {
    expect(runGuard(component)).toBe(false);
    expect(translateInstant).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it.each<{ label: string; component: GuardComponent }>([
    {
      label: 'empty component with missing editor and core',
      component: {}
    },
    {
      label: 'clean editor and clean core',
      component: { editor: { busy: false, dirty: false, interest: { saving: false } }, core: { dirty: false } }
    },
    {
      label: 'clean editor with missing interest and core',
      component: { editor: { busy: false, dirty: false } }
    },
    {
      label: 'clean core with missing editor',
      component: { core: { dirty: false } }
    }
  ])('should allow navigation without prompting when nothing is dirty ($label)', ({ component }) => {
    expect(runGuard(component)).toBe(true);
    expect(translateInstant).not.toHaveBeenCalled();
    expect(confirmSpy).not.toHaveBeenCalled();
  });

  it.each<{ label: string; component: GuardComponent; confirmed: boolean }>([
    {
      label: 'editor is dirty and user confirms',
      component: { editor: { busy: false, dirty: true, interest: { saving: false } }, core: { dirty: false } },
      confirmed: true
    },
    {
      label: 'editor is dirty and user cancels',
      component: { editor: { busy: false, dirty: true, interest: { saving: false } }, core: { dirty: false } },
      confirmed: false
    },
    {
      label: 'core is dirty and user confirms',
      component: { editor: { busy: false, dirty: false, interest: { saving: false } }, core: { dirty: true } },
      confirmed: true
    },
    {
      label: 'core is dirty and user cancels',
      component: { editor: { busy: false, dirty: false, interest: { saving: false } }, core: { dirty: true } },
      confirmed: false
    },
    {
      label: 'both editor and core are dirty and user confirms',
      component: { editor: { busy: false, dirty: true, interest: { saving: false } }, core: { dirty: true } },
      confirmed: true
    },
    {
      label: 'core is dirty with missing editor and user cancels',
      component: { core: { dirty: true } },
      confirmed: false
    }
  ])('should prompt with translated message and return $confirmed when $label', ({ component, confirmed }) => {
    confirmSpy.mockReturnValue(confirmed);

    expect(runGuard(component)).toBe(confirmed);
    expect(translateInstant).toHaveBeenCalledTimes(1);
    expect(translateInstant).toHaveBeenCalledWith('SavingsEditor.Discard');
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy).toHaveBeenCalledWith(discardMessage);
  });
});
