# Welcome to your Lovable project

## Gallery administration

Visit `/admin` on the deployed site to manage the gallery. Access is restricted to the
`gallery_admin` role; being signed in alone does not grant access. Changes appear on the
site immediately, with no redeploy.

- **Upload**: select multiple JPEG, PNG or WebP photos, add a description and one or more
  categories (up to 5) to each, and upload them together. Up to three upload at a time,
  each with its own progress and error; retrying skips photos already published.
- **Edit**: change a published photo's description and categories.
- **Rotate**: turn a photo left or right.
- **Remove**: delete a photo after confirming.
- **Change several at once**: tick photos (or *Select all shown* after searching or filtering),
  then add or remove categories on all of them, or remove them all after confirming.
- **Rename or merge a category**: rename a category on every photo at once; choosing an
  existing category's name merges the two.

Photos built into the site (`src/assets`) show until they're imported into R2. After that they
appear in `/admin` like any upload and can be edited, rotated or removed. Import them once per
environment (with the `R2_*` settings in `api/local.settings.json`):

```sh
npm --prefix api run import-builtins -- preview      # check the preview site's /admin first
npm --prefix api run import-builtins -- production
```

The script resizes each photo to at most 2400 px, strips metadata, and is safe to re-run if interrupted; once an import has finished, reruns do nothing, so photos removed in `/admin` stay removed. It marks
`gallery.json` with `"importedBuiltIns": true`, which tells the site to stop showing its built-in copies.

The admin and gallery UI were designed in Lovable (see `AGENTS.md`). Two features are built
but hidden until their backend pieces exist:

- **Cropping** (`VITE_GALLERY_CROP_ENABLED=true`): saves a crop box without changing the
  original. Needs a `/api/gallery-crop` endpoint and Cloudflare image transformations.
- **Resized thumbnails** (`VITE_IMAGE_TRANSFORMS=true`): serves grid images through Cloudflare
  image transformations. Needs transformations enabled on the `sippthesurgeon.com` zone.

### Categories

Category names are 1-30 characters of letters, numbers, spaces, `&`, `'` or `-`, starting
and ending with a letter or number. Extra spaces are collapsed, and a name matching an
existing category apart from capitalization (for example `beards`) reuses the existing
spelling. The gallery's filter buttons are the built-in categories (Fades, Beards, Shop,
Sipp, Design) followed by every other category in use, alphabetically. A photo appears
under each of its categories.

### How it works

Photos live in a Cloudflare R2 bucket served publicly at `https://images.sippthesurgeon.com`:

```
production/gallery.json         list of photos (never cached)
production/photos/<id>.jpg      photo files (cached for a year; names are never reused)
preview/...                     the same layout for preview sites
```

1. The admin page scales each photo so its longest side is at most 2560 px and re-encodes
   it as JPEG (typically under 3 MB). Originals up to 50 MB are accepted.
2. It sends the photo with its description and categories to the site's built-in API
   (`api/`, Node.js 22). Every `/api/*` route requires the `gallery_admin` role.
3. The API decodes and re-encodes the image with `sharp` (rejecting anything that isn't a
   real, non-animated JPEG, PNG or WebP, and stripping EXIF/location data), stores it in R2
   and adds it to `gallery.json`. The list is saved with a conditional write, so
   simultaneous changes are retried instead of overwriting each other.
4. The gallery and homepage read `gallery.json` when they load. If it can't be loaded, the
   built-in photos still show.

Rotating saves the turned image under a new file name (so the year-long cache never serves
the old one) and deletes the old file. Removing takes the photo off the list first, so it
disappears immediately, then deletes the file.

### Production and preview

Only deployments of `main` read and write `production/`; every preview and pull request
uses `preview/`, so testing never touches the live gallery. The admin page shows a notice
on preview sites. The deploy workflow
([`jamesconsultingllc/swa-workflows`](https://github.com/jamesconsultingllc/swa-workflows),
Free plan) decides this by writing `api/environment.json` and setting
`VITE_DEPLOY_ENVIRONMENT`; app settings can't, because Static Web Apps copies production
settings into every preview.

The workflow can also delete the least recently updated preview when all three Free-plan
previews are in use (`preview-limit-policy: delete-oldest`) and delete a merged branch's
preview. Those steps need:

| GitHub setting | Type | Value |
| --- | --- | --- |
| `AZURE_STATIC_WEB_APP_NAME` | variable | Static Web App resource name |
| `AZURE_RESOURCE_GROUP` | variable | Its resource group |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | secrets | Entra app registration used for OIDC |

The app registration needs federated credentials for this repository's `production` and
`preview` GitHub environments and Contributor on the Static Web App. Without these
settings, deployments still work; the preview limit and cleanup steps are skipped.

### Setup

1. **R2 bucket.** In Cloudflare, create an R2 bucket (for example `sipp-gallery`).
2. **Public address.** In the bucket's settings, add the custom domain
   `images.sippthesurgeon.com` (Cloudflare creates the DNS record and certificate).
3. **CORS.** Add a CORS policy allowing `GET` from any origin. The bucket only holds public
   photos; nothing is uploaded from the browser.
4. **Access key.** Create an R2 API token with **Object Read & Write** limited to this
   bucket, then add these Static Web Apps application settings (Settings → Environment
   variables):

   | Setting | Value |
   | --- | --- |
   | `R2_ACCOUNT_ID` | Cloudflare account ID (32 hex characters) |
   | `R2_ACCESS_KEY_ID` | The token's access key ID |
   | `R2_SECRET_ACCESS_KEY` | The token's secret access key |
   | `R2_BUCKET` | Bucket name |

   Never put these in `VITE_*` variables, frontend code, or source control. The API trusts
   the signed-in user only through the managed Static Web Apps proxy, so don't deploy it
   as a standalone Function App. To use a different public address, set
   `VITE_GALLERY_IMAGES_URL` at build time.

5. **Admin access.** Nobody gets the role automatically, including Azure owners. In the
   Static Web App's **Role management**, choose **Invite**, select the Microsoft provider,
   enter the person's Microsoft account email, and set role `gallery_admin` (role names
   allow only letters, numbers and `_`). Open the generated link while signed in to that
   account, then visit `/admin`. Or with the Azure CLI:

   ```sh
   az staticwebapp users invite -n <static-web-app-name> --authentication-provider AAD \
     --user-details <email> --roles gallery_admin --domain www.sippthesurgeon.com \
     --invitation-expiration-in-hours 24
   ```

Photos are no longer stored in git, so keep a backup: for example, periodically copy the
bucket with `rclone sync` (R2 is S3-compatible) to another bucket or a local folder.

### Local checks

```sh
npm ci
npm test
npm run build
npm ci --prefix api
npm --prefix api test
```

Plain Vite does not emulate Azure authentication or `/api`. For the full admin locally, use the
Static Web Apps CLI emulator with Node 22 (see `.nvmrc`) and
[Azure Functions Core Tools v4](https://learn.microsoft.com/azure/azure-functions/functions-run-local)
installed (`winget install Microsoft.Azure.FunctionsCoreTools`). Put the `R2_*` settings in
`api/local.settings.json` (untracked), then:

```sh
npm run dev:swa   # http://localhost:4280/admin — sign in with any name and the gallery_admin role
```

Local runs always use the `preview/` folder in R2. Do not add an authentication bypass for local
development.

If the API fails to start with `Received RST_STREAM with code 2 ... Protocol error`, something on the
machine is intercepting localhost traffic between the Functions host and its Node worker. Ad blockers
and HTTPS filters such as AdGuard, VPNs, or `HTTP(S)_PROXY` variables are typical causes. Exclude
`node.exe` and `func.exe` from filtering, or pause the filter while developing.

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
