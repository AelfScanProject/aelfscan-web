#!/usr/bin/env bash
set -euo pipefail

image=${1:?expected Docker image}
out=${2:?expected output directory}
mkdir -p "$out"
test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = linux/amd64
revision=$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")
test "$revision" = "${GITHUB_SHA:?missing source revision}"
docker image inspect --format '{{.Id}}' "$image" > "$out/image-id"

# Verify the same archive that operations will load.
docker save "$image" | gzip -1 > "$out/image.tar.gz"
docker load -i "$out/image.tar.gz"
test "$(docker image inspect --format '{{.Id}}' "$image")" = "$(cat "$out/image-id")"
container=$(docker run -d --network none -v "$PWD/scripts:/validation:ro" \
  -e NEXT_PUBLIC_CMS_URL=http://127.0.0.1:3218 -e NEXT_PUBLIC_API_URL=http://127.0.0.1:3218 "$image")
cleanup() {
  if [[ $? != 0 ]]; then docker logs --tail 40 "$container" >&2; fi
  docker rm -f "$container" >/dev/null
}
trap cleanup EXIT
test "$(docker exec "$container" id -u)" != 0
docker exec -d "$container" node /validation/maintenance-upstream-fixture.mjs
docker exec "$container" node -e '
  const wait = require("node:timers/promises").setTimeout;
  async function ready() {
    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        const responses = await Promise.all(["http://127.0.0.1:3000/image/aelfscan.svg", "http://127.0.0.1:3218/__stats"]
          .map(url => fetch(url, { signal: AbortSignal.timeout(2000) })));
        if (responses.every(r => r.ok)) return;
      } catch (err) {
        if (attempt === 39) throw err;
      }
      await wait(500);
    }
    throw new Error("Container or upstream fixture did not become ready");
  }
  ready().catch(err => { console.error(err); process.exitCode = 1; });
'

maintenance=$(sed -nE 's/^[[:space:]]*enabled: (true|false),[[:space:]]*$/\1/p' src/maintenance/config.ts)
lookup=$(sed -nE 's/^[[:space:]]*nodeLookup: (true|false),[[:space:]]*$/\1/p' src/maintenance/config.ts)
[[ "$lookup" == true || "$lookup" == false ]]
case "$maintenance" in
  true)
    docker exec "$container" node /validation/verify-maintenance.mjs \
      http://127.0.0.1:3000 http://127.0.0.1:3218 "$lookup" | tee "$out/verification.json"
    ;;
  false) echo 'Normal mode: verified static asset and container startup only.' ;;
  *) echo 'Unrecognized maintenance flag' >&2; exit 1 ;;
esac

cd "$out"
printf '%s\n' "$image" > image-ref
printf 'revision=%s\nplatform=linux/amd64\nmaintenance=%s\n' "$revision" "$maintenance" > metadata.txt
files=(image.tar.gz image-id image-ref metadata.txt)
printf 'nodeLookup=%s\n' "$lookup" >> metadata.txt
if [[ "$maintenance" == true ]]; then files+=(verification.json); fi
sha256sum "${files[@]}" > SHA256SUMS
sha256sum --check SHA256SUMS
if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  printf 'Verified Docker image `%s` (linux/amd64, maintenance=%s)\n\n' "$image" "$maintenance" >> "$GITHUB_STEP_SUMMARY"
  head -1 SHA256SUMS >> "$GITHUB_STEP_SUMMARY"
fi
