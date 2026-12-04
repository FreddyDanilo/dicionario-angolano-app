#!/usr/bin/env bash
# setup-build-cache.sh
#
# One-time setup script: configures ccache globally so that `eas build --local`
# gets high hit rates across runs.
#
# Problem: each `eas build --local` unpacks the project into a fresh UUID
# directory (/var/folders/.../eas-build-local-nodejs/<uuid>/). With the ccache
# default of hash_dir=true, the UUID path enters every object hash → every
# object is a miss on the next build (the script already passes CCACHE_NOHASHDIR=1
# to the EAS subprocess, but that only takes effect after the subprocess starts;
# pod install and early xcodebuild phases use the global config).
#
# Run once: bash scripts/setup-build-cache.sh
# Then run a full build to warm the cache. Subsequent builds will be much faster.

set -euo pipefail

CCACHE_BIN="${CCACHE_BIN:-$(which ccache 2>/dev/null || echo "")}"

if [[ -z "$CCACHE_BIN" ]]; then
  echo "❌  ccache not found. Install with: brew install ccache"
  exit 1
fi

echo "✔  ccache found at: $CCACHE_BIN"
echo "   Configuring global ccache settings…"

"$CCACHE_BIN" --set-config="max_size=20G"
"$CCACHE_BIN" --set-config="hash_dir=false"
# Cover all UUID temp dirs that macOS and EAS use
"$CCACHE_BIN" --set-config="base_dir=/private/var/folders"
"$CCACHE_BIN" --set-config="sloppiness=clang_index_store,include_file_ctime,include_file_mtime,ivfsoverlay,modules,pch_defines,time_macros"
"$CCACHE_BIN" --set-config="compression=true"
"$CCACHE_BIN" --set-config="compression_level=1"

echo ""
echo "   Clearing stale cache (objects have wrong hashes due to old hash_dir=true)…"
"$CCACHE_BIN" -C

echo ""
echo "   Current config:"
"$CCACHE_BIN" --show-config | grep -E "max_size|base_dir|hash_dir|sloppiness|compression"

echo ""
echo "✔  Done. The next full build will warm the cache (~same time as today)."
echo "   From the 2nd build onwards, hit rate should be >85% and iOS compile time ~3–8 min."
echo ""
echo "   Track hit rate with:  ccache -s"
echo "   Clear cache with:     ccache -C"
