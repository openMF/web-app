/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

(function (window) {
  window['env'] = window['env'] || {};

  // BackEnd Environment variables
  window['env']['fineractApiUrls'] = '$FINERACT_API_URLS';

  window['env']['fineractApiUrl'] = '$FINERACT_API_URL';

  window['env']['apiProvider'] = '$FINERACT_API_PROVIDER';

  window['env']['apiVersion'] = '$FINERACT_API_VERSION';

  window['env']['apiActuator'] = '$FINERACT_API_ACTUATOR';

  window['env']['fineractPlatformTenantId'] = '$FINERACT_PLATFORM_TENANT_IDENTIFIER';

  window['env']['fineractPlatformTenantIds'] = '$FINERACT_PLATFORM_TENANTS_IDENTIFIER';

  window['env']['tenantLogoUrl'] = '$TENANT_LOGO_URL';
  window['env']['tenantLogoUrlDark'] = '$TENANT_LOGO_URL_DARK';

  // Language Environment variables
  window['env']['defaultLanguage'] = '$MIFOS_DEFAULT_LANGUAGE';

  window['env']['supportedLanguages'] = '$MIFOS_SUPPORTED_LANGUAGES';

  window['env']['defaultFormatDate'] = '$MIFOS_DEFAULT_FORMAT_DATE';
  window['env']['defaultFormatDatetime'] = '$MIFOS_DEFAULT_FORMAT_DATETIME';

  window['env']['preloadClients'] = '$MIFOS_PRELOAD_CLIENTS';
  window['env']['preloadLoans'] = '$MIFOS_PRELOAD_LOANS';

  // Char delimiter to Export CSV options: ',' ';' '|' ' '
  window['env']['defaultCharDelimiter'] = '$MIFOS_DEFAULT_CHAR_DELIMITER';

  // Display or not the Server Selector
  window['env']['allowServerSwitch'] = '$MIFOS_ALLOW_SERVER_SWITCH_SELECTOR';

  // Display or not the BackEnd Info in the footer and the Login view.
  // Regardless of this setting, it is always available in Admin > System > System Information
  window['env']['displayBackEndInfo'] = '$MIFOS_DISPLAY_BACKEND_INFO';

  // Link opened by "Report issue" in the footer's System information panel. Hidden when empty
  window['env']['reportIssueUrl'] = '$MIFOS_REPORT_ISSUE_URL';

  // Show minimal production hero on login page
  window['env']['productionMode'] = '$MIFOS_PRODUCTION_MODE';
  window['env']['enableGlobalDashboard'] = '$MIFOS_ENABLE_GLOBAL_DASHBOARD';

  // Enable Global Dashboard feature
  window['env']['enableGlobalDashboard'] = '$MIFOS_ENABLE_GLOBAL_DASHBOARD';

  // Display or not the Tenant Selector
  window['env']['displayTenantSelector'] = '$MIFOS_DISPLAY_TENANT_SELECTOR';

  // Documentation base URL for in-app help links
  window['env']['documentationBaseUrl'] = '$MIFOS_DOCUMENTATION_BASE_URL';

  // Time in seconds for Notifications, default 60 seconds
  window['env']['waitTimeForNotifications'] = '$MIFOS_WAIT_TIME_FOR_NOTIFICATIONS';

  // Time in seconds for COB Catch-Up, default 30 seconds
  window['env']['waitTimeForCOBCatchUp'] = '$MIFOS_WAIT_TIME_FOR_CATCHUP';

  // Time in milliseconds for Session idle timeout, default 300000 seconds
  window['env']['sessionIdleTimeout'] = '$MIFOS_SESSION_IDLE_TIMEOUT';

  // Time in milliseconds before the idle timeout at which the user is warned, default 60000 (1 minute)
  window['env']['sessionIdleWarning'] = '$MIFOS_SESSION_IDLE_WARNING';

  // OAuth Server Enabled
  window['env']['oauthServerEnabled'] = '$MIFOS_OAUTH_SERVER_ENABLED';

  // OAuth Server URL
  window['env']['oauthServerUrl'] = '$MIFOS_OAUTH_SERVER_URL';

  // OAuth Server Logout URL
  window['env']['oauthServerLogoutUrl'] = '$MIFOS_OAUTH_SERVER_LOGOUT_URL';

  // OAuth Client Id
  window['env']['oauthAppId'] = '$MIFOS_OAUTH_CLIENT_ID';

  // OAuth Authorize URL
  window['env']['oauthAuthorizeUrl'] = '$MIFOS_OAUTH_AUTHORIZE_URL';

  // OAuth Token URL
  window['env']['oauthTokenUrl'] = '$MIFOS_OAUTH_TOKEN_URL';

  // OAuth Redirect URI
  window['env']['oauthRedirectUri'] = '$MIFOS_OAUTH_REDIRECT_URI';

  // OAuth Scope
  window['env']['oauthScope'] = '$MIFOS_OAUTH_SCOPE';

  // Min Password length
  window['env']['minPasswordLength'] = '$MIFOS_MIN_PASSWORD_LENGTH';

  // Password Regex
  window['env']['minPasswordLength'] = '$MIFOS_MIN_PASSWORD_LENGTH';

  // Enable or Disable HTTP Cache
  window['env']['httpCacheEnabled'] = '$MIFOS_HTTP_CACHE_ENABLED';
  // Seconds a cached GET response stays fresh (default 300)
  window['env']['httpCacheTtlSeconds'] = '$MIFOS_HTTP_CACHE_TTL_SECONDS';

  // Hide client data (mask names)
  window['env']['complianceHideClientData'] = '$MIFOS_COMPLIANCE_HIDE_CLIENT_DATA';

  window['env']['mifosInterbankTransfersApiUrl'] = '$MIFOS_INTERBANK_TRANSFERS_API_URL';
  window['env']['mifosInterbankTransfersApiProvider'] = '$MIFOS_INTERBANK_TRANSFERS_API_PROVIDER';
  window['env']['mifosInterbankTransfersApiVersion'] = '$MIFOS_INTERBANK_TRANSFERS_API_VERSION';
  window['env']['mifosInterbankTransfersEnabled'] = '$MIFOS_INTERBANK_TRANSFERS_ENABLED';
  window['env']['cbIldEnabled'] = '$CB_ILD_ENABLED';
  window['env']['pluginBaseUrl'] = '$PLUGIN_BASE_URL';

  // Remittance Module Environment variables
  window['env']['mifosRemittanceApiClientUrl'] = '$MIFOS_REMITTANCE_API_CLIENT_URL';
  window['env']['mifosRemittanceApiProvider'] = '$MIFOS_REMITTANCE_API_PROVIDER';
  window['env']['mifosRemittanceApiVersion'] = '$MIFOS_REMITTANCE_API_VERSION';
  window['env']['mifosRemittanceEnabled'] = '$MIFOS_REMITTANCE_ENABLED';
  window['env']['mifosRemittanceApiClientHeader'] = '$MIFOS_REMITTANCE_API_CLIENT_HEADER';
  window['env']['mifosRemittanceApiClientKey'] = '$MIFOS_REMITTANCE_API_CLIENT_KEY';

  // Mifos Copilot AI assistant
  // Set MIFOS_ENABLE_COPILOT=true to load the Copilot panel for this deployment (off by default)
  window['env']['enableCopilot'] = '$MIFOS_ENABLE_COPILOT';
  // Base URL of the Copilot gateway, which holds the LLM key server-side and runs banking
  // tools as the logged-in officer. Leave unset to use the built-in mock responses.
  window['env']['copilotMcpBaseUrl'] = '$MIFOS_COPILOT_MCP_BASE_URL';
  // Fineract datatable the gateway files each Copilot turn in, shown in Audit Trails.
  // Must match the gateway's COPILOT_HISTORY_DATATABLE.
  window['env']['copilotHistoryDatatable'] = '$MIFOS_COPILOT_HISTORY_DATATABLE';

  // Optional enrollment evidence consultation; requires the savings plugin (off by default).
  window['env']['enableEnrollmentPipeline'] = '$MIFOS_ENABLE_ENROLLMENT_PIPELINE';

  // Tenant Management administration UI
  // Set MIFOS_ENABLE_TENANT_MANAGEMENT=true where the Fineract tenant management plugin is
  // installed (off by default; a server without it has no tenant administration API)
  window['env']['enableTenantManagement'] = '$MIFOS_ENABLE_TENANT_MANAGEMENT';

  // Enable Role-Based Access Control (RBAC) for menu/button permissions
  // Set to 'true' to enable RBAC, 'false' (default) for backward compatibility
  window['env']['productionModeEnableRBAC'] = '$MIFOS_PRODUCTION_MODE_ENABLE_RBAC';

  // External National ID System Integration
  // API key is injected server-side via nginx proxy_set_header — not exposed to browser
  window['env']['enableExternalNationalIdSystem'] = '$ENABLE_EXTERNAL_NATIONAL_ID_SYSTEM';
  window['env']['externalNationalIdSystemUrl'] = '$EXTERNAL_NATIONAL_ID_SYSTEM_URL';
  window['env']['externalNationalIdSystemApiHeader'] = '$EXTERNAL_NATIONAL_ID_SYSTEM_API_HEADER';
  window['env']['externalNationalIdSystemApiKey'] = '$EXTERNAL_NATIONAL_ID_SYSTEM_API_KEY';
  window['env']['externalNationalIdRegex'] = '$EXTERNAL_NATIONAL_ID_REGEX';

  // Email format validation regex (optional override; leave unset to use the built-in default)
  window['env']['externalEmailRegex'] = '$EXTERNAL_EMAIL_REGEX';

  // Client Address Location (latitude, longitude, and map)
  window['env']['enableLegalFigures'] = '$MIFOS_ENABLE_LEGAL_FIGURES';
  // WEB-1571 client economic activity tab, risk preview and file completeness (savings plugin)
  window['env']['enableEconomicActivity'] = '$MIFOS_ENABLE_ECONOMIC_ACTIVITY';
  window['env']['enableClientAddressLocation'] = '$MIFOS_ENABLE_CLIENT_ADDRESS_LOCATION';

  window['env']['enableNpaAccounting'] = '$MIFOS_ENABLE_NPA_ACCOUNTING';

  // Mexican VAT (IVA) breakdown from the MX IVA plugin in the loan General tab
  window['env']['enableMxIva'] = '$MIFOS_ENABLE_MX_IVA';

  // OIDC Plugin Environment variables
  window['env']['oidcServerEnabled'] = '$FINERACT_PLUGIN_OIDC_ENABLED';
  window['env']['oidcBaseUrl'] = '$FINERACT_PLUGIN_OIDC_BASE_URL';
  window['env']['oidcClientId'] = '$FINERACT_PLUGIN_OIDC_CLIENT_ID';
  window['env']['oidcApiUrl'] = '$FINERACT_PLUGIN_OIDC_API_URL';
  window['env']['oidcFrontUrl'] = '$FINERACT_PLUGIN_OIDC_FRONTEND_URL';
})(this);
