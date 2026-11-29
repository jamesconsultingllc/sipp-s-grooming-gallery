# Welcome to your Lovable project

## Gallery administration

Visit `/admin` on the deployed Azure Static Web App to upload gallery photos. Access is
restricted to the `gallery_admin` role; being signed in alone does not grant access.
Select multiple JPEG, PNG, and WebP images up to 10 MB each, add a description and
category for each, and upload them in one action. Up to three transfers run concurrently;
each photo has its own progress/error state. Retrying a batch skips successful uploads.

### Categories

Each photo is assigned an existing category or a new one via **New category...**. There
are no category folders: every image's category is stored in its JSON sidecar
(`src/images/<id>.jpg.json`), and the gallery's filter buttons are built from the default
categories (Fades, Beards, Shop, Sipp, Design) plus any category used by an uploaded photo,
sorted alphabetically. A new category appears after its first photo is published.

Category names are 1-30 characters of letters, numbers, spaces, `&`, `'` or `-`, starting
and ending with a letter or number. Extra spaces are collapsed, and a name matching an
existing category apart from capitalization (for example `beards`) reuses the existing
category. To rename or merge categories, edit the `category` value in the sidecar files.

The upload flow is:

1. The managed Static Web Apps API (`api/`) verifies the administrator role and issues a
   five-minute, HTTPS-only, create-only SAS for one uniquely named blob.
2. The browser uploads directly to the private `gallery-uploads` container.
3. A **separately deployed** Azure Function (`gallery-worker/`) detects the blob, validates
   and re-encodes it (stripping EXIF/location data), and atomically commits the image and
   a JSON description/category sidecar into `src/images` using the GitHub Git Data API.
4. Only after GitHub publication succeeds does the worker delete the blob. The existing
   repository deployment workflow rebuilds the site; both gallery views automatically
   include the new image. Upload confirmation means stored, not yet publicly deployed.

### Production and preview uploads

One storage account and one worker serve every environment. The API puts each upload
under `production/` or `preview/` in the container; the browser can't choose, because the
upload link only covers that one blob.

- **Production** (pushes to `main`): `production/` uploads are committed to
  `GALLERY_GITHUB_BRANCH` (`main`) and appear on the live site.
- **Previews and pull requests**: `preview/` uploads are committed to
  `GALLERY_PREVIEW_BRANCH` (default `gallery-preview-uploads`), which the worker creates from
  `main` on first use. Never merge that branch; delete it to discard test photos.

Deployment uses the reusable
[`jamesconsultingllc/swa-workflows`](https://github.com/jamesconsultingllc/swa-workflows) Free-plan
workflow. It writes `api/environment.json` and only marks pushes to `main` as production. App
settings can't decide this, because Static Web Apps copies production settings into every
preview. The admin page shows a notice on preview sites.

Each preview's address is added to the storage CORS rules on deploy, and addresses of previews
that no longer exist are removed. A merged feature branch's preview environment is deleted, and
when all three Free-plan previews are in use the least recently updated one is deleted
(`preview-limit-policy: delete-oldest`). This needs:

| GitHub setting | Type | Value |
| --- | --- | --- |
| `GALLERY_STORAGE_ACCOUNT` | variable | Storage account name |
| `AZURE_STATIC_WEB_APP_NAME` | variable | Static Web App resource name |
| `AZURE_RESOURCE_GROUP` | variable | Its resource group |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | secrets | Entra app registration used for OIDC |

The app registration needs federated credentials for the `production` and `preview`
GitHub environments of this repository, and permission to manage the Static Web App and
list the storage account keys (for example Contributor on the resource group). Without
these settings, previews still deploy but uploads from them fail at CORS.

### Azure setup (required before uploads work)

The source code does not provision cloud resources or secrets. The existing Static Web
Apps workflow already deploys `api/`; the blob worker cannot run there because managed
Static Web Apps functions support HTTP triggers only.

1. Create a general-purpose v2 Azure Storage account and a **private** container named
   `gallery-uploads`. Allow browser access to its Blob endpoint through the storage
   firewall. Under Blob service CORS, allow the live site's exact HTTPS origin
   (the workflow adds and removes preview origins), methods `PUT, OPTIONS`, allowed headers
   `content-type,x-ms-blob-type,x-ms-meta-alt,x-ms-meta-category`, exposed headers
   `etag,x-ms-request-id`, and max age `300`. Do not use a wildcard origin.
2. Add `GALLERY_STORAGE_CONNECTION_STRING` as a Static Web Apps application setting.
   This must be a key-based HTTPS connection string for SAS signing. Never put it in
   `VITE_*` variables, frontend code, or source control. The API must stay behind the
   **managed Static Web Apps proxy**: do not deploy it as a publicly accessible standalone
   function, since its identity header is trusted only through that proxy.
3. Grant admin access. Nobody gets the role automatically, including Azure owners. In the
   Static Web App's **Role management**, choose **Invite**, select the Microsoft provider,
   enter the person's Microsoft account email, and set role `gallery_admin` (role names
   allow only letters, numbers and `_`). Open the generated link while signed in to that
   account, then visit `/admin`. Sign-in uses the built-in `/.auth/login/aad` provider.
   Or with the Azure CLI:

   ```sh
   az staticwebapp users invite -n <static-web-app-name> --authentication-provider AAD \
     --user-details <email> --roles gallery_admin --domain www.sippthesurgeon.com \
     --invitation-expiration-in-hours 24
   ```
4. Create a separate Azure Functions v4 app using Node.js 22 on a plan supporting
   polling Blob triggers (for example classic Consumption or Premium, **not Flex
   Consumption**). Configure its host storage setting `AzureWebJobsStorage`, plus:

   | Worker application setting | Value |
   | --- | --- |
   | `FUNCTIONS_WORKER_RUNTIME` | `node` |
   | `GALLERY_STORAGE_CONNECTION_STRING` | Same gallery storage connection string |
   | `GALLERY_GITHUB_REPOSITORY` | `jamesconsultingllc/sipp-s-grooming-gallery` |
   | `GALLERY_GITHUB_BRANCH` | `main` (or an explicitly chosen deployment branch) |
   | `GALLERY_PREVIEW_BRANCH` | Optional; branch for preview uploads (default `gallery-preview-uploads`, must differ) |
   | `GALLERY_GITHUB_TOKEN` | Fine-grained PAT limited to this repository with Contents read/write |

   Store secrets in Azure application settings or Key Vault references. Use a dedicated
   publishing identity, rotate its token, and ensure branch protection permits that
   identity's direct commits. The worker refuses to use the production branch for
   preview uploads.
5. From a Linux environment with Node.js 22, Azure Functions Core Tools v4, and Azure
   login configured, deploy the worker separately:

   ```sh
   cd gallery-worker
   npm ci
   func azure functionapp publish <YOUR-GALLERY-FUNCTION-APP-NAME>
   ```

   Publish from this folder, not the repository root. For remote builds enable Azure's
   dependency build so `sharp` is installed for the target Linux runtime; do not ship
   native dependencies installed on a different operating system.

The worker uses a polling Blob trigger; publication can take several minutes on a
Consumption plan, plus the site build/deployment time. Concurrent commits are retried
without force-pushing. Duplicate invocations do not create duplicate image commits.
Processing failures are logged, retain the blob, and use Azure Functions' built-in
retries. Monitor Application Insights and the `webjobs-blobtrigger-poison` queue;
after fixing a publication failure, re-upload the retained image through `/admin` or
re-drive its poison message. Invalid files, animation, mismatched file formats, and
images exceeding 40 million pixels are rejected by the worker even if the browser
accepts them. They remain private and require operator cleanup. A successful repository
commit followed by a failed website deployment also requires operator attention.

### Local checks

```sh
npm ci
npm test
npm run build
npm ci --prefix api
npm --prefix api test
npm ci --prefix gallery-worker
npm --prefix gallery-worker test
```

Plain Vite does not emulate Azure authentication or `/api`. Use the deployed site or
the Static Web Apps CLI emulator for manual admin testing. Do not add an authentication
bypass for local development. Keep any Functions `local.settings.json` untracked.

## Project info

**URL**: https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID

## How can I edit this code?

There are several ways of editing your application.

**Use Lovable**

Simply visit the [Lovable Project](https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID) and start prompting.

Changes made via Lovable will be committed automatically to this repo.

**Use your preferred IDE**

If you want to work locally using your own IDE, you can clone this repo and push changes. Pushed changes will also be reflected in Lovable.

The only requirement is having Node.js & npm installed - [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating)

Follow these steps:

```sh
# Step 1: Clone the repository using the project's Git URL.
git clone <YOUR_GIT_URL>

# Step 2: Navigate to the project directory.
cd <YOUR_PROJECT_NAME>

# Step 3: Install the necessary dependencies.
npm i

# Step 4: Start the development server with auto-reloading and an instant preview.
npm run dev
```

**Edit a file directly in GitHub**

- Navigate to the desired file(s).
- Click the "Edit" button (pencil icon) at the top right of the file view.
- Make your changes and commit the changes.

**Use GitHub Codespaces**

- Navigate to the main page of your repository.
- Click on the "Code" button (green button) near the top right.
- Select the "Codespaces" tab.
- Click on "New codespace" to launch a new Codespace environment.
- Edit files directly within the Codespace and commit and push your changes once you're done.

## What technologies are used for this project?

This project is built with:

- Vite
- TypeScript
- React
- shadcn-ui
- Tailwind CSS

## How can I deploy this project?

Simply open [Lovable](https://lovable.dev/projects/REPLACE_WITH_PROJECT_ID) and click on Share -> Publish.

## Can I connect a custom domain to my Lovable project?

Yes, you can!

To connect a domain, navigate to Project > Settings > Domains and click Connect Domain.

Read more here: [Setting up a custom domain](https://docs.lovable.dev/features/custom-domain#custom-domain)
