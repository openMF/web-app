/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

export interface ExternalServiceAvailabilityContext {
  [key: string]: unknown;
}

/** A setting of an external service. */
export interface ExternalServiceSetting {
  /** Name of the property in `GET /externalservice/{name}`. */
  name: string;
  label: string;
  /** Keys and passwords are never shown. */
  secret?: boolean;
  /** Fineract returns `true` or `false` as text. */
  boolean?: boolean;
}

export interface ExternalServiceConfiguration {
  id: string;
  /** Name of the service in `/externalservice/{name}`. */
  configurationName: string;
  /** Settings the service needs, in the order of its edit form. */
  settings: readonly ExternalServiceSetting[];
  /** Settings that tell where the service connects to, joined with a colon. */
  addressSettings: readonly string[];
  label: string;
  description: string;
  icon: string;
  route: string[];
  requiredPermission?: string | string[];
  isAvailable?: (context: ExternalServiceAvailabilityContext) => boolean;
}

export const EXTERNAL_SERVICE_REGISTRY: readonly ExternalServiceConfiguration[] = [
  {
    id: 'amazon-s3',
    label: 'labels.heading.S3 Amazon External Service',
    description: 'labels.text.S3 Amazon Service Configuration',
    icon: 'cloud',
    route: ['amazon-s3'],
    configurationName: 'S3',
    settings: [
      { name: 's3_bucket_name', label: 'labels.inputs.S3 Bucket Name' },
      { name: 's3_access_key', label: 'labels.inputs.S3 Access Key', secret: true },
      { name: 's3_secret_key', label: 'labels.inputs.S3 Secret Key', secret: true }
    ],
    addressSettings: ['s3_bucket_name']
  },
  {
    id: 'sms',
    label: 'labels.heading.SMS External Service',
    description: 'labels.text.SMS Service Configuration',
    icon: 'comment-alt',
    route: ['sms'],
    configurationName: 'SMS',
    settings: [
      { name: 'host_name', label: 'labels.inputs.Host Name' },
      { name: 'port_number', label: 'labels.inputs.Port Number' },
      { name: 'end_point', label: 'labels.inputs.End Point' },
      { name: 'tenant_app_key', label: 'labels.inputs.Tenant App Key', secret: true }
    ],
    addressSettings: [
      'host_name',
      'port_number'
    ]
  },
  {
    id: 'email',
    label: 'labels.heading.Email External Service',
    description: 'labels.text.Email Service Configuration',
    icon: 'envelope',
    route: ['email'],
    configurationName: 'SMTP',
    settings: [
      { name: 'username', label: 'labels.inputs.Username' },
      { name: 'password', label: 'labels.inputs.Password', secret: true },
      { name: 'host', label: 'labels.inputs.Host' },
      { name: 'port', label: 'labels.inputs.Port' },
      { name: 'useTLS', label: 'labels.inputs.Use TLS', boolean: true },
      { name: 'fromEmail', label: 'labels.inputs.From Email' },
      { name: 'fromName', label: 'labels.inputs.From Name' }
    ],
    addressSettings: [
      'host',
      'port'
    ]
  },
  {
    id: 'notification',
    label: 'labels.heading.Notification External Service',
    description: 'labels.text.Notification Service Configuration',
    icon: 'bell',
    route: ['notification'],
    configurationName: 'NOTIFICATION',
    settings: [
      { name: 'server_key', label: 'labels.inputs.Server Key', secret: true },
      { name: 'gcm_end_point', label: 'labels.inputs.GCM End Point' },
      { name: 'fcm_end_point', label: 'labels.inputs.FCM End Point' }
    ],
    addressSettings: ['fcm_end_point']
  }
];

export function hasExternalServicePermission(
  service: ExternalServiceConfiguration,
  userPermissions: string[],
  rbacEnabled: boolean
): boolean {
  if (!service.requiredPermission || !rbacEnabled) {
    return true;
  }

  if (userPermissions.includes('ALL_FUNCTIONS')) {
    return true;
  }

  const requiredPermissions = Array.isArray(service.requiredPermission)
    ? service.requiredPermission
    : [service.requiredPermission];

  return requiredPermissions.some((permission: string) => {
    const trimmedPermission = permission.trim();
    return (
      trimmedPermission !== '' &&
      (userPermissions.includes(trimmedPermission) ||
        (trimmedPermission.startsWith('READ_') && userPermissions.includes('ALL_FUNCTIONS_READ')))
    );
  });
}

export function isExternalServiceAvailable(
  service: ExternalServiceConfiguration,
  context: ExternalServiceAvailabilityContext
): boolean {
  return service.isAvailable ? service.isAvailable(context) : true;
}

export function getVisibleExternalServices(
  registry: readonly ExternalServiceConfiguration[],
  context: ExternalServiceAvailabilityContext,
  userPermissions: string[],
  rbacEnabled: boolean
): ExternalServiceConfiguration[] {
  return registry.filter(
    (service: ExternalServiceConfiguration) =>
      isExternalServiceAvailable(service, context) &&
      hasExternalServicePermission(service, userPermissions, rbacEnabled)
  );
}
