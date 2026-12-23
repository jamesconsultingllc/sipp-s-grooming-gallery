# Gallery architecture
- Use the existing Azure authentication and gallery API contracts; frontend role gating never substitutes for server authorization.
- Keep environment selection, validation, category matching, and image URLs in gallery-photos; share the query between public galleries and admin so mutations refresh all views.
- Prepare uploads in gallery-uploads and cap the queue at three concurrent tasks to keep mobile uploads bounded.
- Keep crop controls behind the crop flag and use react-easy-crop for original-pixel coordinates; never modify the original image in the browser.

## Integration and E2E tests

Unit tests alone don't make a feature complete here. Which suites a change needs:

| Suite | Required when | How to run | Where it runs |
|---|---|---|---|
| Gallery API (`api/test`) | Any change to upload, delete, listing, sign-in rules or photo storage | `cd api && npm test`. It uses a stand-in for the photo storage, so also check the change on the preview site | By hand. CI does not run it yet |
| E2E | Any new or changed page or user flow, and always for gallery admin: sign in, upload, crop and delete. Each flow needs its happy path, its main error and an accessibility check | Playwright is set up, but no tests exist yet. The first change to a flow adds them | Not yet |

### When work is Done

- A work item is Done only when every suite its change needs, from the table above, has run and passed
  on the final code. Link the run, or paste the result, in the work item.
- A skipped, cancelled or missing run is not a pass. Check that the job really ran.
- If a suite can't run yet, leave the work item open, say why in it, and link the work item that
  will fix the suite. Only the owner can accept the gap, and that decision is recorded in the item.
- Never skip, weaken or delete a scenario to get a green run. A flaky scenario gets its own work item.
- A change that doesn't alter behavior, such as docs or a refactor, needs no new scenarios, but the
  existing suites must still pass.
