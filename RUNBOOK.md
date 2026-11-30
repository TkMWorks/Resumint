# Resumint: deploy runbook

**https://resumint.websites.tkmworks.co.in**: drop in a JSON file, get a PDF résumé. A static,
client-side app: the PDF is built in the visitor's browser and nothing is uploaded. It ships as
one more app on the `tkmworks-websites` platform: whatever lands in `sites/resumint/` in the Prod
bucket is live at that hostname immediately, and listed on the portal within a minute.

Public GitHub app, so it uses the platform's GitHub path: GitHub Actions → OIDC → CICD hub role
(`gh-hub-sites`) → `GitHubSitePublisherRole` in Prod, which can write only under `sites/*`. No new
DNS record, certificate, distribution or pipeline.

```
resumint/                                # GitHub: TkMWorks/resumint
├── .github/workflows/deploy-site.yml    # test → build → check-dist → [approve] → publish
├── scripts/
│   ├── publish-site.sh                  # upload order, cache headers, prune (the site kit's job)
│   ├── check-dist.mjs                   # gate on dist/: CSP meta, no personal data, router model
│   ├── obfuscate.mjs  e2e.mjs  shots.mjs  build-schema.ts  render-sample.ts
├── site.json                            # the portal card
├── samples/example.json                 # the only sample that ships
├── samples/private/                     # your own résumés: gitignored, never deployed
└── src/ public/ tests/ index.html vite.config.ts
```

## How a request is served

| Visitor asks for | Router | Bucket key |
|---|---|---|
| `resumint.websites.tkmworks.co.in/` | no extension: SPA route | `sites/resumint/index.html` |
| `…/assets/core-3f2a….js` | app file | `sites/resumint/assets/core-3f2a….js` |
| `…/resume.schema.json` | app file | `sites/resumint/resume.schema.json` |
| `websites.tkmworks.co.in/sites/resumint/x` | `301` to `https://resumint.websites.tkmworks.co.in/x` | none |

Resumint has no client-side routes, so the "no dots in route segments" rule never bites.
Build base path is `/`: the app owns its whole subdomain.

## Before the first deploy

1. **The websites platform is live.**
   ```bash
   curl -sI https://websites.tkmworks.co.in/ | head -n 1                 # 200
   curl -sI https://anything.websites.tkmworks.co.in/ | head -n 1        # 404: wildcard works, no such app yet
   curl -s https://websites.tkmworks.co.in/data/sites.json               # the catalog exists
   ```
2. **The three organization variables exist** (set at the end of the websites runbook, step 4):
   ```bash
   gh variable list --org TkMWorks | grep -E 'TKM_SITES_(HUB_ROLE_ARN|PUBLISHER_ROLE_ARN|BUCKET)'
   ```
   They are visible to the new repository (repository access: all, or include `resumint`).
3. **Bucket region.** The workflow assumes `us-east-1`. If `SiteBucketName` lives elsewhere,
   set the repository variable `TKM_SITES_REGION`.
4. **Nothing already uses the name.**
   ```bash
   aws s3 ls s3://$SITES_BUCKET/sites/resumint/ --profile $PROD_PROFILE   # empty or error
   ```

## Deploy

### 1. Check locally (Node 20+)

```bash
npm ci
npm test                  # 43 tests with your private samples; 28 pass and 13 skip on a fresh clone
npm run build             # schema → tsc → vite → obfuscate
npm run check:dist        # must print: check-dist OK (also scans for e-mails/phone numbers; add your own
                          # patterns, one regex per line, to samples/private/pii.txt)
npm run e2e               # headless Chrome on the dev server AND the production build
```

### 2. Create the repository and environment (once)

Unzip into a folder named `resumint`, then:

```bash
git init -b main
gh repo create TkMWorks/resumint --public --source . --remote origin   # or create it in the UI
```

Settings → Environments → **websites** (if the apps already use it, it exists): required
reviewers = you; deployment branches = `main` only. Create it before the first push, so the
first run waits for approval instead of failing.

### 3. Push, and confirm nothing personal goes up

```bash
git add .
git ls-files | grep -iE 'private|profile'     # must print nothing
git commit -m "Resumint" && git push -u origin main
```

### 4. Approve

Actions → "Deploy to websites.tkmworks.co.in". The `test` job runs by itself. The `deploy`
job waits for your approval, then re-checks the exact build with `check-dist`, assumes the hub
role, chains to the publisher role and runs `publish-site.sh`:

1. hashed assets (`assets/`): immutable, cached a year
2. other files except HTML: cached 5 minutes
3. HTML: `no-cache`, uploaded last, so no page ever points at a file that isn't there yet
4. `site.json`
5. prune: files the new build no longer has are deleted (`site.json` is kept)

### 5. Check

```bash
H=https://resumint.websites.tkmworks.co.in
curl -sI $H/ | head -n 1                                              # 200
curl -s  $H/ | grep -c 'Content-Security-Policy'                      # 1 (the <meta>; the distribution sends no CSP)
curl -sI $H/ | grep -iE 'strict-transport|x-content-type|x-frame'     # from the platform's headers policy
curl -s  $H/resume.schema.json | grep '"$id"'                         # https://resumint.websites.tkmworks.co.in/…
curl -sI $H/some/route | head -n 1                                    # 200: SPA rule
curl -s  https://websites.tkmworks.co.in/data/sites.json | grep -i resumint   # within a minute
```

Then in a browser: open the site, **Load example**, switch Layout, open **Compare layouts**
and **JSON guide**, download the sample JSON, edit it and drop it back. DevTools → Console
must show no CSP or network errors.

## Update

Push to `main`, approve the run. HTML is `no-cache`, so the new version shows on the next page
load. A manual redeploy: Actions → Run workflow.

## Roll back

- **Code:** `git revert` the commit and push, or re-run an earlier successful workflow run (it
  re-publishes that run's artifact).
- **Files:** restore earlier object versions in the site bucket (versioned, 30 days).
- **Unlist only:** set `"visibility": "hidden"` in `site.json` and deploy.
- **Take offline:** `aws s3 rm s3://$SITES_BUCKET/sites/resumint/ --recursive` with the internal
  publisher role. The portal drops it within a minute and the subdomain returns the 404 page.

## Protection against copying: what applies on the shared platform

| Layer | Status |
|---|---|
| Build: terser mangling, no source maps, one chunk per template, obfuscation of our chunks (not pdfmake) | Applies. `check-dist` fails the deploy on any `.map` file. |
| Runtime: hostname lock in the core chunk (`resumint.websites.tkmworks.co.in`, plus localhost for dev) | Applies. Verified in e2e on the real hostname and a foreign one. |
| CSP | Applies, as a `<meta>` tag injected at build (the platform sends none). No inline script, no eval, nothing from other origins. `frame-ancestors` can't live in a meta tag; the platform's `X-Frame-Options: SAMEORIGIN` covers framing. |
| Per-app edge rules (`Sec-Fetch-Site` gate on `/assets/*.js`, WAF rate limit) | **Dropped.** The distribution is shared and publisher roles can't touch it. Adding them to the shared stack would affect every app. |
| Legal: `LICENSE` (placeholder, all rights reserved), footer notice | Applies. Replace the placeholder with your real terms. |

There is no backend, so there is nothing to abuse beyond bandwidth: the whole app is about
2.5 MB (mostly fonts and pdfmake), inside CloudFront's always-free tier at this traffic.

## Known limits

- **Stale tabs.** Pruning deletes old hashed files. A tab opened before a deploy that hasn't yet
  loaded the PDF library or fonts will fail on first use; a reload fixes it.
- **Kit files were written from the kit's README.** `scripts/publish-site.sh` and
  `.github/workflows/deploy-site.yml` follow the behaviour described there, but the kit's own
  files weren't in the project. If yours differ (role-chaining inputs, variable names, upload
  order), prefer the kit's versions and keep the `check-dist` steps.
- **`site.json` repo link** assumes `https://github.com/TkMWorks/resumint`.
- **Visitor counting** (`visit.js`) isn't included. Adding it means allowing
  `connect-src https://apps.tkmworks.co.in` in the CSP and softening the footer's "no file is sent
  anywhere" line, which would then be about files only.
- **Actions are pinned by major version**, not commit SHA. Pin them if the org policy requires.

## Variables

| Variable | Level | Default | Meaning |
|---|---|---|---|
| `TKM_SITES_HUB_ROLE_ARN` | organization | none | CICD hub role (OIDC) |
| `TKM_SITES_PUBLISHER_ROLE_ARN` | organization | none | Prod `GitHubSitePublisherRole` |
| `TKM_SITES_BUCKET` | organization | none | `SiteBucketName` stack output |
| `TKM_SITE_ID` | repository | `resumint` | subdomain / folder |
| `TKM_SITES_REGION` | repository | `us-east-1` | bucket region |
| `TKM_NODE_VERSION` | repository | `22` | Node for the build |

## Local work

```bash
npm start                                   # dev server, hot reload → http://localhost:5173
npm run local                               # obfuscated build with the meta CSP → http://localhost:4173
npm run sample -- in.json out.pdf compact   # render from the command line
npm run shots -- samples/example.json       # screenshots into out/shots
```
