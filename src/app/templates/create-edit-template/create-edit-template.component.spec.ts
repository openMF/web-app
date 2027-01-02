/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faMinus, faPlus } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, Observable, of } from 'rxjs';

import { ThemingService } from 'app/shared/theme-toggle/theming.service';
import { TemplatesService } from '../templates.service';
import { CreateEditComponent } from './create-edit-template.component';

describe('CreateEditComponent', () => {
  const templateData = {
    entities: [
      { id: 0, name: 'client' },
      { id: 1, name: 'loan' }
    ],
    types: [
      { id: 0, name: 'Document' },
      { id: 2, name: 'SMS' }
    ],
    template: {
      id: 76,
      entity: 'client',
      type: 'SMS',
      name: 'SELF_SERVICE_LOGIN_SUCCESS_EMAIL_SUBJECT',
      text: '<p>Original</p>',
      mappers: [] as any[]
    }
  };

  const withText = (text: string) => ({ ...templateData, template: { ...templateData.template, text } });

  let router: { navigate: jest.Mock };
  let templatesService: { createTemplate: jest.Mock; updateTemplate: jest.Mock };
  let changeDetector: { markForCheck: jest.Mock };

  function createComponent(
    mode: 'create' | 'edit',
    data = templateData,
    theme: Observable<string> = of('light-theme')
  ): CreateEditComponent {
    TestBed.resetTestingModule();
    router = { navigate: jest.fn() };
    changeDetector = { markForCheck: jest.fn() };
    templatesService = {
      createTemplate: jest.fn().mockReturnValue(of({ resourceId: 77 })),
      updateTemplate: jest.fn().mockReturnValue(of({ resourceId: data.template?.id }))
    };

    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ActivatedRoute, useValue: { data: of({ templateData: data, mode }) } },
        { provide: Router, useValue: router },
        { provide: TemplatesService, useValue: templatesService },
        { provide: ThemingService, useValue: { theme } },
        { provide: ChangeDetectorRef, useValue: changeDetector }
      ]
    });

    let component: CreateEditComponent;
    TestBed.runInInjectionContext(() => {
      component = new CreateEditComponent();
    });
    component.ngOnInit();
    return component;
  }

  it('includes the template id in the update payload on edit submit', () => {
    const component = createComponent('edit');
    jest.spyOn(component, 'getEditorContent').mockReturnValue('<p>Updated</p>');

    component.submit();

    expect(templatesService.updateTemplate).toHaveBeenCalledWith(
      {
        id: templateData.template.id,
        entity: 0,
        type: 2,
        name: 'SELF_SERVICE_LOGIN_SUCCESS_EMAIL_SUBJECT',
        text: '<p>Updated</p>',
        mappers: []
      },
      templateData.template.id
    );
    expect(templatesService.createTemplate).not.toHaveBeenCalled();
  });

  it('does not add an id to the create payload', () => {
    const component = createComponent('create');
    component.templateForm.patchValue({
      entity: 1,
      type: 2,
      name: 'New Template',
      text: '<p>Draft</p>'
    });
    jest.spyOn(component, 'getEditorContent').mockReturnValue('<p>Created</p>');

    component.submit();

    const [payload] = templatesService.createTemplate.mock.calls[0];
    expect(payload).not.toHaveProperty('id');
    expect(payload).toMatchObject({
      entity: 1,
      type: 2,
      name: 'New Template',
      text: '<p>Created</p>'
    });
    expect(templatesService.updateTemplate).not.toHaveBeenCalled();
  });

  describe('mappers', () => {
    const clientMapper = {
      mapperorder: 0,
      mapperkey: 'client',
      mappervalue: 'clients/{{clientId}}?tenantIdentifier=default'
    };
    const loanMapper = {
      mapperorder: 1,
      mapperkey: 'loan',
      mappervalue: 'loans/{{loanId}}?associations=all&tenantIdentifier=default'
    };

    it('keeps the saved mappers when only the name of a template is changed', () => {
      const mappers = [
        clientMapper,
        loanMapper
      ];
      const component = createComponent('edit', {
        ...templateData,
        template: { ...templateData.template, mappers }
      });
      component.templateForm.get('name').setValue('Renamed');

      component.submit();

      const [payload] = templatesService.updateTemplate.mock.calls[0];
      expect(payload.name).toBe('Renamed');
      expect(payload.mappers).toEqual(mappers);
    });

    it('sends the default mapper of a new template with the field names of the API', () => {
      const component = createComponent('create');

      component.submit();

      expect(templatesService.createTemplate.mock.calls[0][0].mappers).toEqual([clientMapper]);
    });

    it('lets the user add a mapper to a template that has none', async () => {
      const updateTemplate = jest.fn().mockReturnValue(of({ resourceId: 76 }));
      await TestBed.configureTestingModule({
        imports: [
          CreateEditComponent,
          TranslateModule.forRoot()
        ],
        providers: [
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { data: of({ templateData: withText('Hello'), mode: 'edit' }) } },
          { provide: TemplatesService, useValue: { updateTemplate } },
          { provide: ThemingService, useValue: { theme: of('light-theme') } }
        ]
      }).compileComponents();
      TestBed.inject(FaIconLibrary).addIcons(faMinus, faPlus);
      jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const fixture = TestBed.createComponent(CreateEditComponent);
      fixture.detectChanges();
      const click = (label: string) => {
        const buttons: HTMLButtonElement[] = Array.from(fixture.nativeElement.querySelectorAll('button'));
        const button = buttons.find((element) => element.textContent.trim() === label);
        expect(button).toBeDefined();
        button.click();
        fixture.detectChanges();
      };

      click('labels.buttons.Advanced Options');
      click('labels.buttons.Add');
      const inputs: HTMLInputElement[] = Array.from(fixture.nativeElement.querySelectorAll('.mapper-row input'));
      expect(inputs).toHaveLength(2);
      [
        clientMapper.mapperkey,
        clientMapper.mappervalue
      ].forEach((value, index) => {
        inputs[index].value = value;
        inputs[index].dispatchEvent(new Event('input'));
      });
      fixture.componentInstance.submit();

      expect(updateTemplate.mock.calls[0][0].mappers).toEqual([clientMapper]);
    });
  });

  describe('text format', () => {
    it('opens the HTML editor for a template that contains markup', () => {
      expect(createComponent('edit').textFormat).toBe('html');
    });

    it('opens the plain text editor for a template without markup and submits the text verbatim', () => {
      const text = 'Hi {{client.displayName}}, you & yours owe < 5';
      const component = createComponent('edit', withText(text));

      expect(component.textFormat).toBe('plain');

      component.submit();

      expect(templatesService.updateTemplate.mock.calls[0][0].text).toBe(text);
    });

    it('defaults a new SMS template to plain text and other types to HTML while the text is empty', () => {
      const component = createComponent('create');
      expect(component.textFormat).toBe('html');

      component.templateForm.get('type').setValue(2);
      expect(component.textFormat).toBe('plain');

      component.templateForm.get('type').setValue(0);
      expect(component.textFormat).toBe('html');

      component.templateForm.get('text').setValue('Keep me');
      component.templateForm.get('type').setValue(2);
      expect(component.textFormat).toBe('html');
    });

    it('preserves the original HTML when switching to plain text and back without editing', () => {
      const html = '<p>Hello <b>{{name}}</b></p>\n<p>You &amp; yours</p>';
      const component = createComponent('edit');
      component.templateForm.get('text').setValue(html);

      component.setTextFormat('plain');
      expect(component.textFormat).toBe('plain');
      expect(component.templateForm.get('text').value).toBe('Hello {{name}}\n\nYou & yours');

      component.setTextFormat('html');
      expect(component.textFormat).toBe('html');
      expect(component.templateForm.get('text').value).toBe(html);
      component.submit();
      expect(templatesService.updateTemplate.mock.calls[0][0].text).toBe(html);
    });

    it('converts edited plain text to HTML instead of restoring the previous HTML', () => {
      const component = createComponent('edit');
      component.templateForm.get('text').setValue('<p>Hello <b>{{name}}</b></p>');

      component.setTextFormat('plain');
      component.templateForm.get('text').setValue('Updated {{name}}');
      component.setTextFormat('html');

      expect(component.textFormat).toBe('html');
      expect(component.templateForm.get('text').value).toBe('<p>Updated {{name}}</p>');
    });

    it('converts plain text when a parameter is inserted before switching back to HTML', () => {
      const component = createComponent('edit');
      component.templateForm.get('text').setValue('<p>Hello <b>world</b></p>');

      component.setTextFormat('plain');
      component.addText(' {{name}}');
      component.setTextFormat('html');

      expect(component.templateForm.get('text').value).toBe('<p>Hello world {{name}}</p>');
    });

    it('preserves exact plain text across a round trip through HTML even with extra blank lines or CRLF', () => {
      const text = 'first\r\n\r\n\r\nsecond\n   \nthird';
      const component = createComponent('edit', withText(text));

      component.setTextFormat('html');
      component.templateForm.get('text').setValue('<p>first</p>\n<p>second</p>\n<p>third</p>');
      component.setTextFormat('plain');

      expect(component.textFormat).toBe('plain');
      expect(component.templateForm.get('text').value).toBe(text);
    });

    it('uses the edited HTML when switching back to plain text after modifying HTML', () => {
      const component = createComponent('edit', withText('Hello'));

      component.setTextFormat('html');
      component.templateForm.get('text').setValue('<p><strong>Hello</strong> world</p>');
      component.setTextFormat('plain');
      expect(component.templateForm.get('text').value).toBe('Hello world');

      component.setTextFormat('html');
      expect(component.templateForm.get('text').value).toBe('<p><strong>Hello</strong> world</p>');
    });

    it('preserves whitespace-only HTML across a round trip through plain text', () => {
      const html = '<p>&nbsp;</p>';
      const component = createComponent('edit', withText(html));

      component.setTextFormat('plain');
      expect(component.templateForm.get('text').value).toBe('');

      component.setTextFormat('html');
      expect(component.templateForm.get('text').value).toBe(html);
    });

    it('normalizes self-closing br tags when comparing unchanged HTML', () => {
      const text = 'line1\r\nline2';
      const component = createComponent('edit', withText(text));

      component.setTextFormat('html');
      component.templateForm.get('text').setValue('<p>line1<br />line2</p>');
      component.setTextFormat('plain');

      expect(component.templateForm.get('text').value).toBe(text);
    });

    it('discards saved format snapshots when entity changes reset the text', () => {
      const component = createComponent('create');
      component.templateForm.get('text').setValue('<p><b>Client</b></p>');
      component.setTextFormat('plain');

      component.templateForm.get('entity').setValue(1);
      component.setTextFormat('html');

      expect(component.templateForm.get('text').value).toBe('');
    });

    it('discards saved format snapshots when type switches format while text is empty', () => {
      const component = createComponent('create');
      component.templateForm.get('text').setValue('<p>&nbsp;</p>');
      component.setTextFormat('plain');
      component.templateForm.get('type').setValue(0);

      expect(component.textFormat).toBe('html');
      expect(component.templateForm.get('text').value).toBe('');

      component.setTextFormat('plain');
      component.setTextFormat('html');
      expect(component.templateForm.get('text').value).toBe('');
    });

    it('submits leading and trailing whitespace unchanged after a round trip through HTML and back', () => {
      const text = '\nDear {{client.displayName}},\n\nBalance & more \n';
      const component = createComponent('edit', withText(text));

      component.setTextFormat('html');
      component.setTextFormat('plain');
      component.submit();

      expect(templatesService.updateTemplate.mock.calls[0][0].text).toBe(text);
    });

    it('submits the original plain text after a round trip through HTML and back', () => {
      const text = 'first\n\nsecond & third\nfourth';
      const component = createComponent('edit', withText(text));

      component.setTextFormat('html');
      component.setTextFormat('plain');
      component.submit();

      expect(templatesService.updateTemplate.mock.calls[0][0].text).toBe(text);
    });

    it('inserts a parameter at the cursor of the plain text editor', () => {
      const component = createComponent('edit', withText('Dear , welcome'));
      const textarea = { selectionStart: 5, selectionEnd: 5, focus: jest.fn(), setSelectionRange: jest.fn() };
      component.plainTextEditor = { nativeElement: textarea } as any;

      component.addText('{{client.displayName}}');

      expect(component.templateForm.get('text').value).toBe('Dear {{client.displayName}}, welcome');
      expect(textarea.focus).toHaveBeenCalled();
      expect(textarea.setSelectionRange).toHaveBeenCalledWith(27, 27);
    });

    it('appends a parameter when the plain text editor is not rendered', () => {
      const component = createComponent('edit', withText('Dear '));

      component.addText('{{client.displayName}}');

      expect(component.templateForm.get('text').value).toBe('Dear {{client.displayName}}');
    });
  });

  describe('theme changes', () => {
    afterEach(() => jest.useRealTimers());

    it('keeps the editor visible on the initial theme and does not touch change detection', () => {
      const component = createComponent('edit');

      expect(component.editorVisible).toBe(true);
      expect(component.themeKey).toBe('light-theme');
      expect(changeDetector.markForCheck).not.toHaveBeenCalled();
    });

    it('does not re-create the editor when the theme active on load is dark', () => {
      const component = createComponent('edit', templateData, of('dark-theme'));

      expect(component.themeKey).toBe('dark-theme');
      expect(component.editorVisible).toBe(true);
      expect(changeDetector.markForCheck).not.toHaveBeenCalled();
    });

    it('re-creates the editor and marks the OnPush view for check when the theme changes', () => {
      jest.useFakeTimers();
      const theme = new BehaviorSubject('light-theme');
      const component = createComponent('edit', templateData, theme);

      theme.next('dark-theme');

      expect(component.themeKey).toBe('dark-theme');
      expect(component.editorVisible).toBe(false);
      expect(changeDetector.markForCheck).toHaveBeenCalledTimes(1);

      jest.runOnlyPendingTimers();

      expect(component.editorVisible).toBe(true);
      expect(changeDetector.markForCheck).toHaveBeenCalledTimes(2);
    });
  });
});
