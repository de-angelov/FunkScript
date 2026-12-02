#!/usr/bin/env bash
set -euo pipefail

tag="$1"
release_sha="$2"
git check-ref-format "refs/tags/$tag"
[[ "$release_sha" =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid release commit SHA.' >&2; exit 1; }
git cat-file -e "$release_sha^{commit}"

# Fetch an existing tag into a temporary ref so annotated and lightweight tags
# can both be checked without modifying an existing local tag.
status=0
git ls-remote --exit-code --refs origin "refs/tags/$tag" >/dev/null || status=$?
if [[ "$status" == 0 ]]; then
  git fetch --no-tags origin "refs/tags/$tag:refs/release-tag-check/$tag"
  existing_sha="$(git rev-parse "refs/release-tag-check/$tag^{commit}")"
  if [[ "$existing_sha" != "$release_sha" ]]; then
    echo "Tag $tag already points to $existing_sha, not $release_sha." >&2
    exit 1
  fi
  echo "Tag $tag already points to $release_sha."
elif [[ "$status" == 2 ]]; then
  git config user.name 'github-actions[bot]'
  git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
  git tag -a "$tag" "$release_sha" -m "Release $tag"
  git push origin "refs/tags/$tag:refs/tags/$tag"
else
  echo "Could not check remote tag $tag." >&2
  exit "$status"
fi
