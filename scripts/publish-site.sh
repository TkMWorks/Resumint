#!/usr/bin/env bash
# Publish one single-page app to https://<app>.websites.tkmworks.co.in/
#
#   publish-site.sh <app-id> <dist-dir> [site.json]
#
# Needs credentials for a publisher role (GitHubSitePublisherRole or
# InternalSitePublisherRole) and SITES_BUCKET set to the stack's SiteBucketName.
# Used unchanged by the GitHub workflow and the CodeCommit buildspec.
#
# Order matters, so visitors never load a page whose assets aren't there yet:
#   1. hashed assets (immutable, cached for a year)
#   2. other files (cached 5 minutes)
#   3. HTML (no-cache: always revalidated, so a deploy shows on the next load)
#   4. site.json, if given (the portal lists the app from it)
#   5. delete files the new build no longer has (site.json is kept)
# No CloudFront invalidation is needed, and the publisher roles can't make one.
#
# IMMUTABLE_DIRS (default "assets static _app/immutable _next/static") names the
# folders whose file names carry a content hash. Put nothing else there.
set -euo pipefail

app="${1:-}"; dist="${2:-}"; manifest="${3:-}"
bucket="${SITES_BUCKET:?Set SITES_BUCKET to the tkmworks-websites stack output SiteBucketName}"
immutable_dirs="${IMMUTABLE_DIRS:-assets static _app/immutable _next/static}"

if [[ ! "$app" =~ ^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$ ]]; then
  echo "App id '$app' must be a DNS label: lowercase letters, digits and hyphens, 1-63 characters." >&2
  exit 2
fi
if [[ ! -f "$dist/index.html" ]]; then
  echo "$dist/index.html not found: build the app first, or pass the right output folder." >&2
  exit 2
fi
if [[ -n "$manifest" ]]; then
  [[ -f "$manifest" ]] || { echo "site.json '$manifest' not found." >&2; exit 2; }
  python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); assert isinstance(d, dict)' "$manifest" \
    || { echo "$manifest is not a JSON object." >&2; exit 2; }
fi

dest="s3://$bucket/sites/$app/"
echo "Publishing $dist to $dest"

hashed_include=(); hashed_exclude=()
for d in $immutable_dirs; do
  if [[ -d "$dist/$d" ]]; then hashed_include+=(--include "$d/*"); fi
  hashed_exclude+=(--exclude "$d/*")
done

# 1. Hashed assets: never change under the same name.
if (( ${#hashed_include[@]} )); then
  aws s3 sync "$dist" "$dest" --only-show-errors --exclude '*' "${hashed_include[@]}" \
    --cache-control 'public, max-age=31536000, immutable'
fi

# 2. Everything else except HTML and site.json: short cache.
aws s3 sync "$dist" "$dest" --only-show-errors "${hashed_exclude[@]}" \
  --exclude '*.html' --exclude 'site.json' \
  --cache-control 'public, max-age=300'

# 3. HTML: always uploaded (sync could skip a same-size edit), always revalidated.
aws s3 cp "$dist" "$dest" --recursive --only-show-errors --exclude '*' --include '*.html' \
  --cache-control 'no-cache' --content-type 'text/html; charset=utf-8'

# 4. The portal entry.
if [[ -n "$manifest" ]]; then
  aws s3 cp "$manifest" "${dest}site.json" --only-show-errors \
    --cache-control 'no-cache' --content-type 'application/json'
fi

# 5. Remove what the new build doesn't have. Everything else was uploaded above,
# so --size-only makes this pass delete-only in practice.
aws s3 sync "$dist" "$dest" --only-show-errors --delete --size-only --exclude 'site.json'

echo "Published: https://$app.${PORTAL_DOMAIN:-websites.tkmworks.co.in}/"
