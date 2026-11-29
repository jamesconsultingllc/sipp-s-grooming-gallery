# Welcome to your Lovable project

## Gallery administration

Visit `/admin` on the deployed Azure Static Web App to upload gallery photos. Access is
restricted to the `gallery_admin` role; being signed in alone does not grant access.
Select multiple JPEG, PNG, and WebP photos, add a description and category for each, and
upload them in one action. Up to three photos upload at a time; each has its own progress
and error state, and retrying a batch skips photos that were already published.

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

### How uploads work

1. The browser scales each photo so its longest side is at most 2560 px and re-encodes it
   as JPEG (typically under 3 MB). Originals up to 50 MB are accepted.
2. It sends the photo with its description and category to `POST /api/gallery-upload`, the
   site's built-in API (`api/`, Node.js 22). The route requires the `gallery_admin` role.
3. The API decodes and re-encodes the image with `sharp` (rejecting anything that isn't a
   real, non-animated JPEG, PNG or WebP, and stripping EXIF/location data), then commits the
   image and its JSON sidecar to `src/images` in one commit through the GitHub API.
4. The deploy workflow rebuilds the site, and both gallery views include the new photo,
   typically 2-3 minutes after upload. A batch creates one commit per photo; the workflow
   cancels superseded runs, so the batch appears together after the last photo.

There is no storage account or separate Function App. If GitHub is unavailable the photo
is marked as failed in the admin page and can be retried. Concurrent uploads are retried
without force-pushing.

### Removing photos

The admin page's **Published photos** section lists every photo uploaded through `/admin`.
**Remove** asks for confirmation, then `POST /api/gallery-delete` deletes the image and its
sidecar from `src/images` in one commit. The photo disappears after the site redeploys.
On a preview site, removal only changes the preview branch. Photos built into the gallery
code (`src/assets`) aren't listed and can't be removed here.

### Production and preview uploads

- **Production** (pushes to `main`): photos are committed to `GALLERY_GITHUB_BRANCH`
  (default `main`) and appear on the live site.
- **Previews and pull requests**: photos are committed to `GALLERY_PREVIEW_BRANCH`
  (default `gallery-preview-uploads`), which is created from `main` on first use. Never
  merge that branch; delete it to discard test photos. The admin page shows a notice on
  preview sites.

Deployment uses the reusable
[`jamesconsultingllc/swa-workflows`](https://github.com/jamesconsultingllc/swa-workflows)
Free-plan workflow. It writes `api/environment.json`, marking only pushes to `main` as
production. App settings can't decide this, because Static Web Apps copies production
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

1. **GitHub token.** Create a fine-grained personal access token with access to only this
   repository and **Contents: Read and write**. Add these Static Web Apps application
   settings (Settings → Environment variables):

   | Setting | Value |
   | --- | --- |
   | `GALLERY_GITHUB_TOKEN` | The token |
   | `GALLERY_GITHUB_REPOSITORY` | `jamesconsultingllc/sipp-s-grooming-gallery` |
   | `GALLERY_GITHUB_BRANCH` | Optional; defaults to `main` |
   | `GALLERY_PREVIEW_BRANCH` | Optional; defaults to `gallery-preview-uploads`, must differ |

   Never put the token in `VITE_*` variables, frontend code, or source control. Branch
   protection on `main` must allow the token's owner to push directly. Rotate it before it
   expires. The API trusts the signed-in user only through the managed Static Web Apps
   proxy, so don't deploy it as a standalone Function App.

2. **Admin access.** Nobody gets the role automatically, including Azure owners. In the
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

### Local checks

```sh
npm ci
npm test
npm run build
npm ci --prefix api
npm --prefix api test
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
