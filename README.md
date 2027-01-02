# Mifos® X Web App ![build](https://github.com/openMF/web-app/actions/workflows/build.yml/badge.svg)

## Overview

Mifos® X Web App is a modern single-page application (SPA) built on top of the Mifos® X platform for financial inclusion. It serves as the default web interface for the Mifos® user community.

**Technologies Used:**

- HTML5, SCSS, and TypeScript
- Angular 20 framework
- Angular Material components

## 📋 Table of Contents

- [Overview](#overview)
- [Quick Links](#quick-links)
- [Installation Guide](#installation-guide)
  - [Prerequisites](#prerequisites-for-all-methods)
  - [Backend Setup](#backend-setup-required-first)
  - [Frontend Setup](#frontend-setup-web-app)
    - [Method 1: Manual Installation](#method-1-manual-installation)
    - [Method 2: Docker](#method-2-docker-container-only)
    - [Method 3: Docker Compose](#method-3-docker-compose-frontend-only)
- [Default Login Credentials](#default-login-credentials)
- [Development Commands](#development-commands)
- [Proxy Configuration](#proxy-configuration)
  - [Sandbox Proxy](#using-the-sandbox-proxy-default)
  - [Local Fineract](#using-a-local-fineract-instance)
  - [Testing the Proxy](#testing-the-proxy)
- [Configuration Options](#configuration-options)
  - [Environment Variables for Docker](#environment-variables-for-docker)
    - [Fineract Backend](#fineract-backend-settings)
    - [Language Settings](#language-settings-i18n)
    - [Date Formats](#date-and-datetime-format-settings)
    - [Session & Performance](#session--performance-settings)
    - [Password Policy](#password-policy-settings)
    - [Email Validation](#email-validation-settings)
    - [UI Display](#ui-display-settings)
    - [OAUTH](#oauth-settings)
    - [OIDC](#oidc-settings)
    - [External National ID](#external-national-id-system-integration)
    - [Interbank Transfers](#interbank-transfers-settings)
    - [Mifos Copilot](#mifos-copilot-settings)
    - [Remittance Module](#remittance-module-settings)
  - [Client Data Masking](#client-data-masking-example)
- [Production Mode](#production-mode)
- [Interbank Transfer Menu](#interbank-transfer-menu)
- [Role-Based Access Control](#role-based-access-control-rbac)
- [Mifos Copilot](#mifos-copilot)
- [Releases](#releases)
- [Pull Request Previews](#pull-request-previews)
- [Contributing](#contributing)
- [Related Projects](#related-projects)

## Quick Links

- [Live Demo](https://demo.mifos.community/#/login) (Updated nightly — sandbox data is reset every 6 hours; test data and transient state may be cleared.)
- [GitHub Repository](https://github.com/openMF/web-app)
- [Slack Channel](https://app.slack.com/client/T0F5GHE8Y/CJJGJLN10)
- [Jira Board of Mifos](https://mifosforge.jira.com/jira/your-work)
- [Jira Board of Mifos Web App Project](https://mifosforge.jira.com/jira/software/c/projects/WEB/boards/62)
- [Financial Analytics Dashboards Documentation](./Dashboard.md)
- [AI Assistance Test Results](./AI.md)

## Installation Guide

### Prerequisites for All Methods

- Git: [Download here](https://git-scm.com/downloads)
- Mifos® X Backend (Apache Fineract®) - **Required before running the web app**

### Backend Setup (REQUIRED FIRST)

Before installing the web app, you need to set up the Apache Fineract® backend server:

1. **Choose ONE of these backend options:**
   - **Option A: Use existing remote server**
   - Use the [demo (MariaDB)](https://demo.mifos.community) — sandbox data is reset every 6 hours; test data and transient state may be cleared.
   - Use the [demo (Keycloak)](https://oauth.mifos.community)
   - Use the [demo (2FA)](https://2fa.mifos.community)
   - Use the [demo (Oidc)](https://oidc.mifos.community)
   - Use the [demo (Postgres)](https://elephant.mifos.community)
   - Configure to your server by updating API URLs in environment files

   - **Option B: Install local Fineract server**

     [Installation Guide](https://github.com/apache/fineract?tab=readme-ov-file#instructions-how-to-run-for-local-development)

   - **Option C: Docker Compose for local full-stack E2E testing**
     - `docker-compose.e2e.yml` starts PostgreSQL, Apache Fineract®, and the Web App together (note that the root `docker-compose.yml` starts the frontend only).
     - See [playwright/README.md](./playwright/README.md) for E2E stack commands: `npm run e2e:docker` is a one-shot test run that stops and removes the backend and frontend containers when it finishes, whereas `npm run e2e:docker:up` keeps the stack running with the E2E frontend already serving on `http://localhost:4200/`. When that stack is running, use its frontend directly instead of starting Method 2 or Method 3 (which also use port `4200`).

2. **Configure environment files to point to your backend:**
   - Update `src/environments/environment.ts` (development)
   - Update `src/environments/environment.prod.ts` (production)
   - Change OAuth2 settings if needed (disabled by default)

### Frontend Setup (Web App)

Choose ONE of the following methods to install the web app:

#### Method 1: Manual Installation

1. Install Node.js **26.13.0 LTS** (codename "Lithium", supported until April 2029): [Download here](https://nodejs.org/en/download/)
   - The `engines` field in `package.json` requires `node >= 26.13.0` and `npm >= 10.0.0`.
   - On Linux, official Node 26 binaries are linked against `libatomic` — install it if your distribution does not provide it (e.g. `sudo apt-get install libatomic1`).
2. Install Angular CLI:
   ```bash
   npm install -g @angular/cli@20.3.27
   ```
   Angular 20.3 officially supports Node.js ^20.19.0 || ^22.12.0 || ^24.0.0 — Node.js 26 support lands in Angular 22+. The project runs on Node 26.13.0 in practice (build, lint, tests, and E2E all verified green) but stays on Angular 20 for this release and will revisit the Angular upgrade separately.
3. Clone the repository:
   ```
   git clone https://github.com/openMF/web-app.git
   ```
   For Windows:
   ```
   git clone https://github.com/openMF/web-app.git --config core.autocrlf=input
   ```
4. Navigate to the project directory:
   ```
   cd web-app
   ```
5. Install dependencies:
   ```
   npm install
   ```
6. Start the development server:
   ```
   ng serve
   ```
7. Access the application at `http://localhost:4200/`

#### Method 2: Docker Container Only

1. Pull the Docker image:

   ```bash
   docker pull openmf/web-app:1.14
   ```

   _(Note: Pinning to a release tag such as `:1.14` is recommended for production; use `:dev` for the latest development build.)_

2. Run the container:

   Pass environment variables inline with `-e`:

   ```bash
   docker run -d -p 4200:80 \
     -e FINERACT_API_URL=https://demo.mifos.community \
     -e FINERACT_API_URLS=https://demo.mifos.community,https://localhost:8443 \
     openmf/web-app:1.14
   ```

   Or, if you have cloned the repository, create a `.env` file from [`env.sample`](./env.sample) and pass `--env-file .env`:

   ```bash
   cp env.sample .env
   # Edit .env to configure your Fineract backend URL and settings
   docker run -d -p 4200:80 --env-file .env openmf/web-app:1.14
   ```

3. Access the application at `http://localhost:4200/`

#### Method 3: Docker Compose (Frontend Only)

`docker-compose.yml` builds and runs the `mifosx-web-app` frontend container (by default pointing `FINERACT_API_URL` to `https://localhost:8443`, so ensure an Apache Fineract® backend is already running or update `FINERACT_API_URL` in `docker-compose.yml`):

1. Clone the repository:
   ```
   git clone https://github.com/openMF/web-app.git
   cd web-app
   ```
   For Windows:
   ```
   git clone https://github.com/openMF/web-app.git --config core.autocrlf=input
   cd web-app
   ```
2. Start Docker Compose:
   ```
   docker compose up -d
   ```
3. Access the application at `http://localhost:4200/`

_(Note: If you need a single Docker Compose stack that also starts PostgreSQL and Apache Fineract® for E2E testing, see `docker-compose.e2e.yml` and [playwright/README.md](./playwright/README.md)—the E2E stack runs its own frontend container on port `4200`.)_

## Default Login Credentials

When using the development server with basic authentication:

- **Username:** mifos
- **Password:** password

**Important:** Do not alter these credentials.

## Development Commands

- **Serve application:** `ng serve`
- **Generate new component:** `ng generate component component-name`
- **Build for production:** `ng build --configuration production` or `npm run build:prod`
- **Get Angular CLI help:** `ng help`

## Proxy Configuration

The web app includes a proxy configuration (`proxy.conf.js`) that allows you to forward API requests to a remote Fineract backend during local development. This helps avoid CORS issues and enables you to work against production-like environments.

### Using the Sandbox Proxy (Default)

By default, the proxy forwards `/fineract-provider` requests to the Mifos sandbox environment:

- **Target:** `https://demo.mifos.community`
- **API Endpoint:** `https://apis.mifos.community` (exposed in the demo environment)
- **System Reset:** Demo test data and transient state are reset every 6 hours (expect data to be periodically cleared).

**Sandbox Environment Variables:**

```bash
FINERACT_API_URLS=https://apis.mifos.community
FINERACT_API_URL=https://apis.mifos.community
FINERACT_API_PROVIDER=/fineract-provider/api
FINERACT_API_ACTUATOR=/fineract-provider
FINERACT_API_VERSION=/v1
FINERACT_PLATFORM_TENANT_IDENTIFIER=default
MIFOS_DEFAULT_LANGUAGE=en-US
MIFOS_SUPPORTED_LANGUAGES=az-AZ,cs-CS,de-DE,en-US,es-MX,es-CL,fr-FR,it-IT,ko-KO,lt-LT,lv-LV,ne-NE,pt-PT,sw-SW
MIFOS_PRELOAD_CLIENTS=true
MIFOS_PRELOAD_LOANS=true
MIFOS_DEFAULT_CHAR_DELIMITER=,
```

### Using a Local Fineract Instance

To proxy to a local Fineract server instead:

Use the provided localhost proxy file (recommended for `ng serve`):

1. Start the dev server with the localhost proxy:

   ```bash
   ng serve --proxy-config proxy.localhost.conf.js
   ```

2. Ensure your local Fineract instance is running on `https://localhost:8443`.

Notes:

- `proxy.localhost.conf.js` forwards `/fineract-provider` to your local backend to avoid CORS during development.
- The `HttpsProxyAgent` / `setupForProxy` logic (present in `proxy.conf.js`) is only necessary when an upstream corporate/HTTP proxy must be used (set via `HTTP_PROXY`/`http_proxy`). It is not required for a direct `localhost` backend.

### Proxy Features

- **CORS Avoidance:** Eliminates cross-origin issues during local development
- **Error Handling:** Vite reports connection failures with HTTP 500
- **Corporate Proxy Support:** Maintains support for corporate proxy agents via `HTTP_PROXY` environment variable

The proxy is configured to work with Fineract endpoints as described in this section.

### Testing the Proxy

Start the development server with `ng serve` and send a request to the proxy.

```bash
curl -i "http://localhost:4200/fineract-provider/api/v1/clients"
```

The backend's HTTP response is forwarded to the client. If the target cannot be reached, the Vite-based
dev server logs a proxy error and returns HTTP 500 with an empty body. The configuration's
`on.proxyReq` and `on.error` callbacks are not registered by the active dev server.

## Configuration Options

### Environment Variables for Docker

All these environment variables can be set when using Docker or Docker Compose:

#### Fineract Backend Settings

| Variable                             | Description                                                          | Default Value                                       |
| ------------------------------------ | -------------------------------------------------------------------- | --------------------------------------------------- |
| FINERACT_API_URLS                    | Fineract server list                                                 | https://demo.mifos.community,https://localhost:8443 |
| FINERACT_API_URL                     | Default Fineract server                                              | https://localhost:8443                              |
| FINERACT_API_ACTUATOR                | Default Fineract Actuator endpoint                                   | /fineract-provider                                  |
| FINERACT_PLATFORM_TENANT_IDENTIFIER  | Default tenant identifier (must align with Fineract `tenants` table) | default                                             |
| FINERACT_PLATFORM_TENANTS_IDENTIFIER | Tenant identifier list (must align with Fineract `tenants` table)    | -                                                   |

#### Language Settings (i18n)

| Variable                  | Description                 | Default Value                                                                       |
| ------------------------- | --------------------------- | ----------------------------------------------------------------------------------- |
| MIFOS_DEFAULT_LANGUAGE    | Default language            | en-US                                                                               |
| MIFOS_SUPPORTED_LANGUAGES | List of supported languages | az-AZ,cs-CS,de-DE,en-US,es-MX,es-CL,fr-FR,it-IT,ko-KO,lt-LT,lv-LV,ne-NE,pt-PT,sw-SW |

#### Date and Datetime Format Settings

| Variable                      | Description                                 | Default Value         |
| ----------------------------- | ------------------------------------------- | --------------------- |
| MIFOS_DEFAULT_FORMAT_DATE     | Default date format for the application     | dd MMMM yyyy          |
| MIFOS_DEFAULT_FORMAT_DATETIME | Default datetime format for the application | dd MMMM yyyy HH:mm:ss |

These environment variables control the default date and datetime formats used throughout the Mifos® X Web App. They can be set in your Docker environment, in the `env.js`/`env.template.js` files, or in your deployment environment.

- `MIFOS_DEFAULT_FORMAT_DATE` sets the default format for displaying dates (e.g., `15 February 2026`).
- `MIFOS_DEFAULT_FORMAT_DATETIME` sets the default format for displaying date and time (e.g., `15 February 2026 14:30:00`).

If a user does not select a custom format in the UI, these values are used as the fallback. You can override them per user in the Settings screen.

**How to set:**

In Docker Compose or Docker:

```bash
MIFOS_DEFAULT_FORMAT_DATE=yyyy-MM-dd
MIFOS_DEFAULT_FORMAT_DATETIME=yyyy-MM-dd HH:mm
```

In `src/assets/env.template.js`:

```js
window['env']['defaultFormatDate'] = '$MIFOS_DEFAULT_FORMAT_DATE';
window['env']['defaultFormatDatetime'] = '$MIFOS_DEFAULT_FORMAT_DATETIME';
```

**Where used:**

These values are read by the application when it starts and are used as the default for date and datetime display in forms, tables, and reports.

Available languages:

| Language        | Code  | File       |
| --------------- | ----- | ---------- |
| Azerbaijani     | az    | az-AZ.json |
| Czech           | cs    | cs-CS.json |
| German          | de    | de-DE.json |
| English         | en    | en-US.json |
| Spanish         | es    | es-MX.json |
| Spanish (Chile) | es-CL | es-CL.json |
| French          | fr    | fr-FR.json |
| Italian         | it    | it-IT.json |
| Korean          | ko    | ko-KO.json |
| Lithuanian      | lt    | lt-LT.json |
| Latvian         | lv    | lv-LV.json |
| Nepali          | ne    | ne-NE.json |
| Portuguese      | pt    | pt-PT.json |
| Swahili         | sw    | sw-SW.json |

#### Session & Performance Settings

| Variable                          | Description                                                                                       | Default Value |
| --------------------------------- | ------------------------------------------------------------------------------------------------- | ------------- |
| MIFOS_SESSION_IDLE_TIMEOUT        | Session timeout in milliseconds. 0 turns it off                                                   | 300000        |
| MIFOS_SESSION_IDLE_WARNING        | Milliseconds before the session timeout at which the user is warned and can stay signed in        | 60000         |
| MIFOS_PRELOAD_CLIENTS             | Load the client list when the Clients view opens. If false, the list loads after a search         | true          |
| MIFOS_PRELOAD_LOANS               | Load the loan list when the Loans view opens. If false, the list loads after a search or a filter | true          |
| MIFOS_DEFAULT_CHAR_DELIMITER      | Character delimiter for CSV exports                                                               | ,             |
| MIFOS_WAIT_TIME_FOR_NOTIFICATIONS | Wait time in seconds for reading notifications                                                    | 60            |
| MIFOS_WAIT_TIME_FOR_CATCHUP       | Wait time in seconds for reading COB Catch-Up status                                              | 30            |
| MIFOS_HTTP_CACHE_ENABLED          | Cache GET responses. Cleared on login, logout and after any save                                  | false         |
| MIFOS_HTTP_CACHE_TTL_SECONDS      | Seconds a cached GET response stays fresh when the HTTP cache is enabled                          | 300           |

#### Password Policy Settings

Password validation for Basic Authentication can be configured via environment variables.

| Variable                  | Description                                      | Default Value  |
| ------------------------- | ------------------------------------------------ | -------------- |
| MIFOS_MIN_PASSWORD_LENGTH | Minimum required password length                 | 8              |
| MIFOS_PASSWORD_REGEX      | Regex pattern used to validate password strength | Default policy |

**Behavior:**

- If `MIFOS_MIN_PASSWORD_LENGTH` is not set, it defaults to `8`.
- If `MIFOS_PASSWORD_REGEX` is not set, the application falls back to the built-in password validation policy.
- These settings apply only to Basic Authentication login and user password validation.
- OAuth/OIDC flows are not affected.

**Docker Example:**

```bash
MIFOS_MIN_PASSWORD_LENGTH=8
MIFOS_PASSWORD_REGEX=^(?=.*[A-Z])(?=.*[a-z])(?=.*\d).{8,50}$
```

#### Email Validation Settings

| Variable             | Description                                           | Default Value                                                         |
| -------------------- | ----------------------------------------------------- | --------------------------------------------------------------------- |
| EXTERNAL_EMAIL_REGEX | Regex pattern used to validate the client email field | `^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$` |

If `EXTERNAL_EMAIL_REGEX` is not set, or is not a valid regular expression, the application falls back to the default pattern above. The email field is optional; the pattern is only checked when a value is entered.

#### Postal Code Lookup Settings

| Variable                        | Description                                                                         | Default Value |
| ------------------------------- | ----------------------------------------------------------------------------------- | ------------- |
| MIFOS_ENABLE_POSTAL_CODE_LOOKUP | Auto-fill city, state and country from the postal code (uses the Zippopotam.us API) | false         |

#### UI Display Settings

| Variable                           | Description                                                         | Default Value |
| ---------------------------------- | ------------------------------------------------------------------- | ------------- |
| MIFOS_DISPLAY_TENANT_SELECTOR      | Display tenant selector in Login view                               | true          |
| MIFOS_DISPLAY_BACKEND_INFO         | Display backend info in footer and Login view                       | false         |
| MIFOS_REPORT_ISSUE_URL             | Link for the footer's "Report issue" button; hidden when empty      |               |
| MIFOS_PRODUCTION_MODE              | Enable production UI mode (see [Production Mode](#production-mode)) | false         |
| MIFOS_ALLOW_SERVER_SWITCH_SELECTOR | Display DNS server list                                             | true          |
| MIFOS_COMPLIANCE_HIDE_CLIENT_DATA  | Hide client names in UI (mask with \*)                              | false         |
| MIFOS_PRODUCTION_MODE_ENABLE_RBAC  | Enable Role-Based Access Control for menus/buttons                  | false         |

#### OAUTH Settings

| Variable                      | Description                                      | Default Value |
| ----------------------------- | ------------------------------------------------ | ------------- |
| MIFOS_OAUTH_SERVER_ENABLED    | Enable the use of OAuth2 server                  | false         |
| MIFOS_OAUTH_SERVER_URL        | Set the OAuth2 server URL (issuer)               |               |
| MIFOS_OAUTH_SERVER_LOGOUT_URL | Set the OAuth2 server logout URL                 |               |
| MIFOS_OAUTH_CLIENT_ID         | Set the OAuth2 Client Id                         |               |
| MIFOS_OAUTH_AUTHORIZE_URL     | Set the OAuth2 authorization endpoint URL        |               |
| MIFOS_OAUTH_TOKEN_URL         | Set the OAuth2 token endpoint URL                |               |
| MIFOS_OAUTH_REDIRECT_URI      | Set the OAuth2 redirect URI after authentication |               |
| MIFOS_OAUTH_SCOPE             | Set the OAuth2 scopes (e.g., openid profile)     |               |

#### OIDC Settings

| Variable                          | Description                    | Default Value |
| --------------------------------- | ------------------------------ | ------------- |
| FINERACT_PLUGIN_OIDC_ENABLED      | Enable the use of Oidc server  | false         |
| FINERACT_PLUGIN_OIDC_BASE_URL     | Set the Oidc server URL        |               |
| FINERACT_PLUGIN_OIDC_CLIENT_ID    | Set the Client Id              |               |
| FINERACT_PLUGIN_OIDC_API_URL      | Set the Client API URL         |               |
| FINERACT_PLUGIN_OIDC_FRONTEND_URL | Set the Front End URL callback |               |

#### External National ID System Integration

These variables enable automatic lookup and auto-fill of client data from an external National ID system (e.g., Mexico's CURP) during client creation and editing.

| Variable                           | Description                                                   | Default Value |
| ---------------------------------- | ------------------------------------------------------------- | ------------- |
| ENABLE_EXTERNAL_NATIONAL_ID_SYSTEM | Set to `true` to enable External National ID lookup           | false         |
| EXTERNAL_NATIONAL_ID_REGEX         | Regex pattern to validate the external ID format (e.g., CURP) |               |

Lookups are sent to `POST /nationalid/lookup` on the Fineract API, so Fineract must have the national ID extension installed. The URL and API key of the external system are configured there (`NATIONALID_URL`, `NATIONALID_APIHEADER`, `NATIONALID_APIKEY`, `NATIONALID_REGEX`, `NATIONALID_TIMEOUT`), never in the web app. Use the same regex on both sides.

When `ENABLE_EXTERNAL_NATIONAL_ID_SYSTEM` is set to `true`, the following fields are auto-filled and disabled during client creation/editing after a successful lookup:

- First Name
- Middle Name
- Last Name
- Date of Birth
- Gender

The user types the External ID value, and if it matches the configured regex, the system calls the Fineract backend to retrieve and auto-fill client information.

**Docker Compose with External National ID:**

```bash
docker-compose -f docker-compose.yml -f docker-compose.external-nationalid.yml up -d
```

For more detailed configuration options, refer to the `env.sample` file in the root directory of the project.

#### Interbank Transfers Settings

| Variable                               | Description                         | Default Value                |
| -------------------------------------- | ----------------------------------- | ---------------------------- |
| MIFOS_INTERBANK_TRANSFERS_API_URL      | The Interbank server url            | https://apis.mifos.community |
| MIFOS_INTERBANK_TRANSFERS_API_PROVIDER | The Interbank server endpoint       | /vnext2                      |
| MIFOS_INTERBANK_TRANSFERS_API_VERSION  | The Interbank server api version    | /v1.0                        |
| MIFOS_INTERBANK_TRANSFERS_ENABLED      | If the Interbank feature is enabled | true                         |

#### Mifos Copilot Settings

These variables configure the Mifos Copilot, an AI assistant panel that lets officers operate Mifos X in natural language. Every action that writes data pauses for an explicit human confirmation.

| Variable                        | Description                                                    | Default Value        |
| ------------------------------- | -------------------------------------------------------------- | -------------------- |
| MIFOS_ENABLE_COPILOT            | If the Copilot panel is enabled                                | false                |
| MIFOS_COPILOT_MCP_BASE_URL      | Base URL of the Copilot gateway (empty uses mock replies)      |                      |
| MIFOS_COPILOT_HISTORY_DATATABLE | Fineract datatable the gateway files each conversation turn in | copilot_conversation |

Set `MIFOS_ENABLE_COPILOT` to `true` to show the panel. With `MIFOS_COPILOT_MCP_BASE_URL` empty the panel answers from built-in mock responses and contacts no server, which is useful for demos and UI work without a gateway. Once a gateway URL is configured, the web app talks only to that gateway: it never holds an LLM key and never calls an LLM directly. The gateway keeps the key server-side and runs banking tools with the logged-in officer's own Fineract credential, so existing permissions and the audit trail still apply.

The gateway also files every turn in a Fineract datatable under the officer's own login, so it is on Fineract's audit record. The panel reads the officer's conversations back from there when they open Recent Chats, which is how they are still there after signing out; the copy in the browser is wiped at sign-out. `MIFOS_COPILOT_HISTORY_DATATABLE` must match the gateway's `COPILOT_HISTORY_DATATABLE`. Officers need `READ_` and `CREATE_` on that datatable (`READ_copilot_conversation` and `CREATE_copilot_conversation` with the default name); without READ the panel shows only the current session. Conversations read back from Fineract stay in memory and are not written to browser storage unless the officer continues one in this session, at which point it is kept like any other conversation started here. With no gateway configured nothing is filed and nothing is read back. Setting up the datatable is described in the gateway's README.

Two consequences of keeping conversations in a Fineract datatable, worth knowing before granting access: READ on the datatable lets a user read every officer's conversations through Fineract's API, not only their own, so grant it as you would `READ_AUDIT`; and CREATE lets a user write a row under another officer's user id, which would then appear in that officer's Recent Chats. Fineract's audit always records the real author.

#### Remittance Module Settings

These variables configure the Remittance Module, which provides a 7-step wizard for processing remittance payouts (search, validate recipient, assign payout, confirm payment, and generate receipt).

| Variable                 | Description                          | Default Value |
| ------------------------ | ------------------------------------ | ------------- |
| MIFOS_REMITTANCE_ENABLED | If the Remittance feature is enabled | false         |

Requests are sent to `/remittances/...` on the Fineract API, so Fineract must have the remittance extension installed. The URL and API key of the remittance service are configured there (`REMITTANCE_URL`, `REMITTANCE_APIHEADER`, `REMITTANCE_APIKEY`, `REMITTANCE_TIMEOUT`), never in the web app.

When `MIFOS_REMITTANCE_ENABLED` is set to `true`, a "Remittances" menu item appears in the sidenav and the `/remittances` route becomes accessible. The module supports the following workflow:

1. **Search Remittance** — Look up a transaction by vendor and external reference ID
2. **Remittance Details** — Review transaction details and status
3. **Search Beneficiary** — Validate the recipient's identity documents
4. **Beneficiary Details** — Review validated recipient info and assign to a Mifos client
5. **Transactional Profile** — Register the transactional profile and assign payout
6. **Confirm Payment** — Final confirmation before payout
7. **Payment Receipt** — View and print the payment receipt

### Client Data Masking Example

When `MIFOS_COMPLIANCE_HIDE_CLIENT_DATA=false` (default):

EMANUEL CASTILLO
MIGUEL TECO

When `MIFOS_COMPLIANCE_HIDE_CLIENT_DATA=true`:

E**\*** C**\*\*\***
M**\*** T\*\*\*

This applies to client name display, e.g. in Institution/Clients list.

## Production Mode

`MIFOS_PRODUCTION_MODE` switches the Web App into a leaner, deployment-oriented UI. It is **disabled by default** (`false`), so existing deployments keep the full development-friendly experience.

```bash
MIFOS_PRODUCTION_MODE=true
```

**What changes when `MIFOS_PRODUCTION_MODE=true`:**

| Area                                     | Behaviour                                                                                                         |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Login page                               | Shows the minimal production hero with branding only                                                              |
| Products → Loan Products → _Create_ menu | The **Create Loan Product (Convenient)** entry is hidden; **Classic** becomes the only loan product creation flow |
| Loan account → Screen Reports            | The **Print** button is available on the screen report output                                                     |

The _Convenient_ flow is the guided wizard for the pre-configured loan profiles (Personal, Two Wheeler, Education, Agriculture, Custom/Advanced), which apply opinionated defaults suited to evaluation and quick setup. In a production tenant, loan products are expected to be created through the **Classic** form, where every field is set explicitly.

`MIFOS_PRODUCTION_MODE` and [`MIFOS_PRODUCTION_MODE_ENABLE_RBAC`](#role-based-access-control-rbac) are independent flags and can be enabled separately.

## Interbank Transfer Menu

By default, the “Interbank Transfer” menu will be displayed in the hamburger menu of the Savings account.

### Role-Based Access Control (RBAC)

**What is RBAC?**
Role-Based Access Control restricts system access and functionality based on user roles and permissions. When enabled, menus and buttons in the WebApp are shown/hidden based on the user's assigned permissions.

**When to enable RBAC:**

- **Production environments** where strict access control is required
- **Multi-tenant systems** with different user roles (Teller, Field Officer, Loan Reviewer, etc.)
- **Compliance requirements** that mandate role-based permissions

**Default Behavior (RBAC Disabled):**
By default, `MIFOS_PRODUCTION_MODE_ENABLE_RBAC=false` maintains **backward compatibility**:

- All menus and buttons are visible to all logged-in users
- Existing deployments continue to work without configuration changes
- Suitable for development, testing, or single-user scenarios

**When RBAC is Enabled:**
Set `MIFOS_PRODUCTION_MODE_ENABLE_RBAC=true` to activate permission-based UI control:

- Menus (Institution, Admin, Reports, Accounting) require specific READ permissions
- Buttons (Create, Edit, Delete, Approve, etc.) require corresponding permissions
- Users see only features they have permissions for
- **Important:** You must configure roles in Apache Fineract® before enabling RBAC

**How to enable RBAC:**

1. **Configure environment variable:**

   ```bash
   MIFOS_PRODUCTION_MODE_ENABLE_RBAC=true
   ```

2. **Create roles in Fineract Admin Panel:**
   - Navigate to: Admin → System → Manage Roles
   - Create roles (e.g., Teller, Field Officer, Loan Reviewer, etc.)
   - Assign appropriate permissions to each role

3. **Assign roles to users:**
   - Navigate to: Admin → Users → Edit User
   - Select appropriate role for each user

**Common role examples include:**

- **Teller**: Cash operations (deposits, withdrawals, repayments)
- **Field Officer**: Client onboarding, loan origination
- **Loan Reviewer**: Credit analysis, loan approval/rejection
- **Treasurer**: Disbursement, accounting, fund movements
- **KYC Officer**: Client identity verification
- **PLD Officer (AML)**: Anti-money laundering monitoring
- **Product Owner**: Product and system configuration

## Mifos Copilot

Mifos Copilot is an AI assistant panel inside the web app. An officer types what they need in
plain language, and the Copilot finds clients, reads repayment schedules, and submits, approves
and disburses loans. Anything that changes a record pauses first: the reply stops and shows a
confirmation card naming the client, the product and the amount, and nothing runs until a human
approves it.

The web app never holds an LLM key and never calls a model directly. It talks only to the
Copilot Gateway, which keeps the key server-side and runs every banking action with the
logged-in officer's own Fineract credential, so existing permissions and the audit trail still
apply.

- **[Copilot Gateway documentation](https://github.com/openMF/mcp-mifosx/blob/main/gateway/README.md)** covers how it works, the tools it can use, the confirmation flow, and how to run and deploy the gateway.
- **[Gateway repository](https://github.com/openMF/mcp-mifosx)** is where the gateway lives.
- [Mifos Copilot Settings](#mifos-copilot-settings) lists the two environment variables that turn the panel on and point it at a gateway.

The panel is off by default. With `MIFOS_COPILOT_MCP_BASE_URL` empty it answers from built-in
mock responses and contacts no server, which is enough for demos and UI work without running a
gateway.

## Releases

The Mifos X Web App uses Semantic Versioning. You can find all formal releases, changelogs, and their supported Apache Fineract® versions on the [GitHub Releases](https://github.com/openMF/web-app/releases) page.

For details on the release process and Docker Hub tagging strategy, see [docs/RELEASE.md](./docs/RELEASE.md).

### 1.0.0 (Tag: 1.0.0-fineract1.11)

This is the first official release of the Mifos® X web application:

- Developed for Apache Fineract® 1.11
- No Self Service area
- GLIM support limited
- JLG not yet supported
- Surveys not yet supported

## Pull Request Previews

Maintainers can comment `/preview` on a pull request to get a temporary public
link to the web app built from that pull request. The preview signs in against
the demo backend (`https://demo.mifos.community`) with the default login
credentials. The link stays up for 30 minutes, or for a chosen time with
`/preview 45` (up to 60 minutes), and then closes. Only people with write
access to this repository can start a preview, and since the preview builds the
pull request's code, only start one for a pull request you have looked over.

## Contributing

We welcome contributions! Before opening a pull request, please read our [contribution guidelines](./CONTRIBUTING.md) for the contribution workflow and PR review and communication guidance.

## Related Projects

[Apache Fineract](https://github.com/apache/fineract) - Apache Fineract® provides open APIs and affordable core banking solution for financial institutions and is the backend for all UIs of the Mifos®.
