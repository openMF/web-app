/**
 * Copyright since 2027 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { ErrorHandlerService } from 'app/core/error-handler/error-handler.service';
import { TasksService } from '../tasks.service';
import { ViewCheckerInboxComponent } from './view-checker-inbox.component';

describe('ViewCheckerInboxComponent', () => {
  let tasksService: {
    executeMakerCheckerAction: jest.Mock;
    deleteMakerChecker: jest.Mock;
  };
  let errorHandler: {
    showSuccess: jest.Mock;
    handleError: jest.Mock;
  };
  let dialogOpen: jest.Mock;
  let navigate: jest.Mock;

  beforeEach(() => {
    tasksService = {
      executeMakerCheckerAction: jest.fn(() => of({})),
      deleteMakerChecker: jest.fn(() => of({}))
    };
    errorHandler = {
      showSuccess: jest.fn(),
      handleError: jest.fn(() => of(undefined))
    };
    dialogOpen = jest.fn();
    navigate = jest.fn();
  });

  function createComponent(checkerInboxDetail: any): ViewCheckerInboxComponent {
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ checkerInboxDetail }) } },
        { provide: MatDialog, useValue: { open: dialogOpen } },
        { provide: Router, useValue: { navigate } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: TasksService, useValue: tasksService },
        { provide: ErrorHandlerService, useValue: errorHandler }
      ]
    });
    return TestBed.runInInjectionContext(() => new ViewCheckerInboxComponent());
  }

  it('parses a valid commandAsJson object and shows command details', () => {
    const component = createComponent({
      id: 10,
      actionName: 'CREATE',
      entityName: 'CLIENT',
      commandAsJson: '{"firstname":"Asha","officeId":1}'
    });

    expect(component.jsondata).toEqual({ firstname: 'Asha', officeId: 1 });
    expect(component.displayJSONData).toBe(true);
  });

  it('hides command details for an empty JSON object', () => {
    const component = createComponent({ id: 10, commandAsJson: '{}' });

    expect(component.jsondata).toEqual({});
    expect(component.displayJSONData).toBe(false);
  });

  it.each([
    [
      'malformed JSON',
      '{bad json'
    ],
    [
      'empty string',
      ''
    ],
    [
      'whitespace string',
      '   '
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
      'JSON null',
      'null'
    ],
    [
      'JSON string',
      '"hello"'
    ],
    [
      'JSON number',
      '42'
    ],
    [
      'JSON array',
      '[1, 2, 3]'
    ]
  ])('falls back cleanly without crashing when commandAsJson is %s', (_label, commandAsJson) => {
    let component!: ViewCheckerInboxComponent;
    expect(() => {
      component = createComponent({ id: 10, commandAsJson });
    }).not.toThrow();

    expect(component.jsondata).toEqual({});
    expect(component.displayJSONData).toBe(false);
  });

  it('still allows approving a checker item whose commandAsJson is malformed', () => {
    dialogOpen.mockReturnValue({ afterClosed: () => of({ confirm: true }) });
    const component = createComponent({ id: 77, actionName: 'APPROVE', entityName: 'LOAN', commandAsJson: '{broken' });

    component.approveChecker();

    expect(tasksService.executeMakerCheckerAction).toHaveBeenCalledWith(77, 'approve');
    expect(errorHandler.showSuccess).toHaveBeenCalledWith('Checker item approved');
    expect(navigate).toHaveBeenCalledWith(['../../'], { relativeTo: expect.anything() });
  });
});
