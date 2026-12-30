/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { HttpBackend, HttpClient, HTTP_INTERCEPTORS } from '@angular/common/http';

/** Environment Configuration */

/** Main Component */
import { WebAppComponent } from './web-app.component';

/** Not Found Component */
import { NotFoundComponent } from './not-found/not-found.component';

/** Custom Modules */
import { CoreModule } from './core/core.module';
import { HomeModule } from './home/home.module';
import { ConfigurationWizardModule } from './configuration-wizard/configuration-wizard.module';
import { PortalModule } from '@angular/cdk/portal';

/** Main Routing Module */
import { AppRoutingModule } from './app-routing.module';
import { DatePipe, LocationStrategy } from '@angular/common';
import { TranslateLoader, TranslateModule, MissingTranslationHandler } from '@ngx-translate/core';
import { TranslateHttpLoader } from '@ngx-translate/http-loader';

import { MatPaginatorIntl } from '@angular/material/paginator';
import { MifosxPaginatorIntl } from './core/i18n/mifosx-paginator-intl';

import { AuthenticationInterceptor as TokenInterceptor } from './core/authentication/authentication.interceptor';
import { TokenInterceptor as ZitadelTokenInterceptor } from './zitadel/token.interceptor';
import { AuthService } from './zitadel/auth.service';
import { environment } from '../environments/environment';
import { CallbackComponent } from './zitadel/callback/callback.component';
import { OAuthModule } from 'angular-oauth2-oidc';
import { provideLottieOptions } from 'ngx-lottie';
import { CustomMissingTranslationHandler } from './core/translation/missing-translation.handler';

@NgModule({
  declarations: [WebAppComponent],
  bootstrap: [WebAppComponent],
  imports: [
    TranslateModule.forRoot({
      loader: {
        provide: TranslateLoader,
        useFactory: (httpBackend: HttpBackend, locationStrategy: LocationStrategy) => {
          const http = new HttpClient(httpBackend);
          // The build goes in the address, so a browser or proxy never keeps the catalogue of an earlier
          // deployment, which would show new labels in English.
          const build = encodeURIComponent(`${environment.version ?? ''}-${environment.fullHash ?? ''}`);
          return new TranslateHttpLoader(http, `/assets/translations/`, `.json?v=${build}`);
        },
        deps: [
          HttpBackend,
          LocationStrategy
        ]
      },
      // Without a default language ngx-translate has no catalogue to fall back on, so any key a
      // locale is missing reaches the missing-translation handler and renders as a raw dotted key.
      // Falling back to en-US degrades a gap to English instead, which is the readable failure.
      defaultLanguage: 'en-US',
      missingTranslationHandler: { provide: MissingTranslationHandler, useClass: CustomMissingTranslationHandler }
    }),
    BrowserModule,
    BrowserAnimationsModule,
    PortalModule,
    CoreModule,
    HomeModule,
    ConfigurationWizardModule,
    AppRoutingModule,
    NotFoundComponent,
    CallbackComponent,
    OAuthModule.forRoot()
  ],
  providers: [
    DatePipe,
    AuthService,
    {
      provide: HTTP_INTERCEPTORS,
      useClass: !environment.OIDC.oidcServerEnabled ? TokenInterceptor : ZitadelTokenInterceptor,
      multi: true
    },
    provideLottieOptions({
      player: () => import('lottie-web')
    }),
    {
      provide: MatPaginatorIntl,
      useClass: MifosxPaginatorIntl
    }
  ]
})
export class AppModule {}
