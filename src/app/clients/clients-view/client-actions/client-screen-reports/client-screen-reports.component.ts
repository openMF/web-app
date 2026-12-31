/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  Renderer2,
  SecurityContext,
  ViewChild,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** rxjs Imports */
import { Subscription } from 'rxjs';

/** Custom Services */
import { ClientsService } from 'app/clients/clients.service';
import { DomSanitizer } from '@angular/platform-browser';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Client Screen Reports Component.
 */
@Component({
  selector: 'mifosx-client-screen-reports',
  templateUrl: './client-screen-reports.component.html',
  styleUrls: ['./client-screen-reports.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ClientScreenReportsComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private clientsService = inject(ClientsService);
  private route = inject(ActivatedRoute);
  private sanitizer = inject(DomSanitizer);
  private renderer = inject(Renderer2);
  private destroyRef = inject(DestroyRef);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Client Screen Reportform. */
  clientScreenReportForm: FormGroup;
  /** Templates Data */
  templatesData: any;
  /** Client Id */
  clientId: any;
  /** HTML Template */
  template: any;
  /** Report request that is still waiting for its answer */
  private reportRequest?: Subscription;

  /** Screen report output reference */
  @ViewChild('screenReport', { static: true }) screenReportRef: ElementRef;

  /**
   * Fetches Client Action Data from `resolve`
   * @param {FormBuilder} formBuilder Form Builder
   * @param {ClientsService} clientsService Clients Service
   * @param {ActivatedRoute} route Activated Route
   * @param {DomSanitizer} sanitizer DOM Sanitizer
   * @param {Renderer2} renderer Renderer 2
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { clientActionData: any }) => {
      this.templatesData = data.clientActionData;
    });
    this.clientId = this.route.parent.snapshot.params['clientId'];
  }

  /**
   * Creates the client screen report form.
   */
  ngOnInit() {
    this.createClientScreenReportForm();
  }

  /**
   * Creates the client screen report form.
   */
  createClientScreenReportForm() {
    this.clientScreenReportForm = this.formBuilder.group({
      templateId: ['']
    });
  }

  /**
   * Prints client screen report
   */
  print() {
    const templateWindow = window.open('', 'Screen Report', 'height=400,width=600');
    if (templateWindow) {
      templateWindow.document.write('<html><head>');
      templateWindow.document.write('</head><body>');
      templateWindow.document.write(this.template ?? '');
      templateWindow.document.write('</body></html>');
      templateWindow.document.close();
      templateWindow.print();
      templateWindow.close();
    }
  }

  /**
   * Submits the form and generates screen report for the client.
   */
  generate() {
    const templateId = this.clientScreenReportForm.get('templateId').value;
    // Only the newest report counts, so a late answer for another report cannot replace it.
    this.reportRequest?.unsubscribe();
    this.reportRequest = this.clientsService
      .retrieveClientReportTemplate(templateId, this.clientId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((response: any) => {
        this.template = this.sanitizer.sanitize(SecurityContext.HTML, response);
        this.renderer.setProperty(this.screenReportRef.nativeElement, 'innerHTML', this.template);
        this.changeDetectorRef.markForCheck();
      });
  }
}
