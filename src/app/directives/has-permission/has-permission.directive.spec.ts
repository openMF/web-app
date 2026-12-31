/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

/** Custom Services */
import { AuthenticationService } from '../../core/authentication/authentication.service';

/** Environment */
import { environment } from '../../../environments/environment';

/** Directive under test */
import { HasPermissionDirective } from './has-permission.directive';

import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals';

@Component({
  standalone: true,
  imports: [HasPermissionDirective],
  template: ` <div *mifosxHasPermission="permission" data-testid="protected-content">Protected Content</div> `
})
class HasPermissionHostComponent {
  permission: string | string[] = 'CREATE_CLIENT';
}

describe('HasPermissionDirective', () => {
  let getCredentialsMock: jest.Mock;
  let originalRbacEnabled: boolean;

  const createHost = (
    permissions: string[] | null | undefined,
    permissionInput: string | string[],
    rbacEnabled = true
  ): ComponentFixture<HasPermissionHostComponent> => {
    environment.productionModeEnableRBAC = rbacEnabled;

    if (permissions === null) {
      getCredentialsMock.mockReturnValue(null);
    } else if (permissions === undefined) {
      getCredentialsMock.mockReturnValue({});
    } else {
      getCredentialsMock.mockReturnValue({ permissions });
    }

    const fixture = TestBed.createComponent(HasPermissionHostComponent);
    fixture.componentInstance.permission = permissionInput;
    fixture.detectChanges();
    return fixture;
  };

  const getProtectedElements = (fixture: ComponentFixture<HasPermissionHostComponent>): NodeListOf<HTMLElement> =>
    fixture.nativeElement.querySelectorAll('[data-testid="protected-content"]');

  beforeEach(async () => {
    originalRbacEnabled = environment.productionModeEnableRBAC;
    getCredentialsMock = jest.fn();

    await TestBed.configureTestingModule({
      imports: [HasPermissionHostComponent],
      providers: [
        {
          provide: AuthenticationService,
          useValue: {
            getCredentials: getCredentialsMock
          }
        }
      ]
    }).compileComponents();
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbacEnabled;
  });

  it('renders the template when RBAC is disabled regardless of user permissions', () => {
    const fixture = createHost([], 'CREATE_CLIENT', false);

    expect(getProtectedElements(fixture).length).toBe(1);
  });

  it('renders the template when the user has ALL_FUNCTIONS', () => {
    const fixture = createHost(['ALL_FUNCTIONS'], 'DELETE_LOAN');

    expect(getProtectedElements(fixture).length).toBe(1);
  });

  it.each<string | string[]>([
    '',
    '   ',
    []
  ])('renders %p for a user with ALL_FUNCTIONS (current super-user behavior)', (permission) => {
    const fixture = createHost(['ALL_FUNCTIONS'], permission);

    expect(getProtectedElements(fixture).length).toBe(1);
  });

  it('renders READ_* permissions when the user has ALL_FUNCTIONS_READ', () => {
    const fixture = createHost(['ALL_FUNCTIONS_READ'], '  READ_CLIENT  ');

    expect(getProtectedElements(fixture).length).toBe(1);
  });

  it('does not render non-READ permissions when the user only has ALL_FUNCTIONS_READ', () => {
    const fixture = createHost(['ALL_FUNCTIONS_READ'], 'CREATE_CLIENT');

    expect(getProtectedElements(fixture).length).toBe(0);
  });

  it('renders when the user has the exact single permission (with whitespace trimmed)', () => {
    const fixture = createHost(
      [
        'READ_CLIENT',
        'CREATE_CLIENT'
      ],
      '  CREATE_CLIENT  '
    );

    expect(getProtectedElements(fixture).length).toBe(1);
  });

  it('does not render when the user lacks the required single permission', () => {
    const fixture = createHost(['READ_CLIENT'], 'UPDATE_CLIENT');

    expect(getProtectedElements(fixture).length).toBe(0);
  });

  it.each([
    '',
    '   '
  ])('does not render for empty or whitespace-only permission %p', (permission) => {
    const fixture = createHost(['CREATE_CLIENT'], permission);

    expect(getProtectedElements(fixture).length).toBe(0);
  });

  it.each<{ label: string; userPermissions: string[]; required: string[] }>([
    {
      label: 'exact match in array',
      userPermissions: ['UPDATE_CLIENT'],
      required: [
        'CREATE_CLIENT',
        'UPDATE_CLIENT'
      ]
    },
    {
      label: 'READ_* via ALL_FUNCTIONS_READ in array',
      userPermissions: ['ALL_FUNCTIONS_READ'],
      required: [
        'CREATE_CLIENT',
        'READ_SAVINGSACCOUNT'
      ]
    }
  ])('renders when at least one permission in an array is granted ($label)', ({ userPermissions, required }) => {
    const fixture = createHost(userPermissions, required);

    expect(getProtectedElements(fixture).length).toBe(1);
  });

  it.each<{ label: string; userPermissions: string[]; required: string[] }>([
    {
      label: 'no matching permissions',
      userPermissions: ['READ_CLIENT'],
      required: [
        'CREATE_CLIENT',
        'DELETE_CLIENT'
      ]
    },
    {
      label: 'empty array',
      userPermissions: ['CREATE_CLIENT'],
      required: []
    }
  ])('does not render for array input when denied ($label)', ({ userPermissions, required }) => {
    const fixture = createHost(userPermissions, required);

    expect(getProtectedElements(fixture).length).toBe(0);
  });

  it.each<{ label: string; permissions: null | undefined }>([
    { label: 'null credentials', permissions: null },
    { label: 'credentials without permissions', permissions: undefined }
  ])('handles $label safely without rendering', ({ permissions }) => {
    const fixture = createHost(permissions, 'CREATE_CLIENT');

    expect(getProtectedElements(fixture).length).toBe(0);
  });

  it.each<unknown>([
    null,
    undefined,
    123,
    {}
  ])('throws an error when permission input is invalid (%p)', (value) => {
    environment.productionModeEnableRBAC = true;
    getCredentialsMock.mockReturnValue({ permissions: ['CREATE_CLIENT'] });

    const fixture = TestBed.createComponent(HasPermissionHostComponent);
    fixture.componentInstance.permission = value as unknown as string;

    expect(() => fixture.detectChanges()).toThrow('hasPermission value must be a string or an array of strings');
  });

  it('throws an error on invalid permission input even when RBAC is disabled', () => {
    environment.productionModeEnableRBAC = false;
    getCredentialsMock.mockReturnValue({ permissions: [] });

    const fixture = TestBed.createComponent(HasPermissionHostComponent);
    fixture.componentInstance.permission = null as unknown as string;

    expect(() => fixture.detectChanges()).toThrow('hasPermission value must be a string or an array of strings');
  });

  it.each<unknown[]>([
    [[null]],
    [[undefined]],
    [[123]],
    [[{}]],
    [
      [
        'CREATE_CLIENT',
        null
      ]
    ]
  ])('throws an error when permission array contains a non-string element (%p)', (value) => {
    environment.productionModeEnableRBAC = true;
    getCredentialsMock.mockReturnValue({ permissions: ['READ_CLIENT'] });

    const fixture = TestBed.createComponent(HasPermissionHostComponent);
    fixture.componentInstance.permission = value as unknown as string[];

    expect(() => fixture.detectChanges()).toThrow('hasPermission value must be a string or an array of strings');
  });

  it.each<unknown[]>([
    [[null]],
    [[undefined]],
    [[123]],
    [[{}]],
    [
      [
        'CREATE_CLIENT',
        null
      ]
    ]
  ])('throws an error when permission array contains a non-string element even when RBAC is disabled (%p)', (value) => {
    environment.productionModeEnableRBAC = false;
    getCredentialsMock.mockReturnValue({ permissions: [] });

    const fixture = TestBed.createComponent(HasPermissionHostComponent);
    fixture.componentInstance.permission = value as unknown as string[];

    expect(() => fixture.detectChanges()).toThrow('hasPermission value must be a string or an array of strings');
  });

  it('clears and updates the view cleanly when the bound permission input changes', () => {
    const fixture = createHost(['CREATE_CLIENT'], 'CREATE_CLIENT');
    expect(getProtectedElements(fixture).length).toBe(1);

    // Granted -> granted should clear the previous embedded view rather than duplicate it.
    fixture.componentInstance.permission = ['CREATE_CLIENT'];
    fixture.detectChanges();
    expect(getProtectedElements(fixture).length).toBe(1);

    fixture.componentInstance.permission = 'DELETE_CLIENT';
    fixture.detectChanges();
    expect(getProtectedElements(fixture).length).toBe(0);

    fixture.componentInstance.permission = 'CREATE_CLIENT';
    fixture.detectChanges();
    expect(getProtectedElements(fixture).length).toBe(1);
  });
});
