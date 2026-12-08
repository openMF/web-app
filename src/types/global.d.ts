interface Window {
  env?: {
    [key: string]: any;
    fineractPlatformTenantId?: string;
    fineractPlatformTenantIds?: string;
    fineractApiUrls?: string;
    fineractApiUrl?: string;
    allow_switching_backend_instance?: boolean;
    apiProvider?: string;
    apiVersion?: string;
    oauthServerEnabled?: string | boolean;
    oauthServerUrl?: string;
    oauthAppId?: string;
    defaultLanguage?: string;
    supportedLanguages?: string;
    preloadClients?: boolean | string;
    preloadLoans?: boolean | string;
    defaultCharDelimiter?: string;
    displayBackEndInfo?: string;
    reportIssueUrl?: string;
    displayTenantSelector?: string;
    waitTimeForNotifications?: number;
    waitTimeForCOBCatchUp?: number;
    sessionIdleTimeout?: number;
    mifosInterbankTransfersApiUrl?: string;
    mifosInterbankTransfersApiProvider?: string;
    mifosInterbankTransfersApiVersion?: string;
    mifosInterbankTransfersEnabled?: boolean;
    mifosRemittanceApiUrl?: string;
    mifosRemittanceApiProvider?: string;
    mifosRemittanceApiVersion?: string;
    mifosRemittanceEnabled?: boolean;
    mifosRemittanceApiKey?: string;
    minPasswordLength?: number;
  };
}
