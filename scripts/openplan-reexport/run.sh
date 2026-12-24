#!/usr/bin/env bash
# Regenerates tests/fixtures/openplan: our files after a trip through OpenPlan3D's own importer and
# exporter, with the edits generate.test.ts makes. Needs an OpenPlan3D web checkout with node_modules
# (default: ../../openplan/openPlan3D-cloud; set OPENPLAN3D_DIR for another place).
set -euo pipefail
here="$(cd "$(dirname "$0")/../.." && pwd)"
export OPENPLAN3D_DIR="${OPENPLAN3D_DIR:-$(cd "$here/../../openplan/openPlan3D-cloud" && pwd)}"
export OK3D_SOURCE_DIR="$here/tests/fixtures/ios"
export OK3D_OUT_DIR="$here/tests/fixtures/openplan"
mkdir -p "$OK3D_OUT_DIR"
"$OPENPLAN3D_DIR/node_modules/.bin/vitest" run --config "$here/scripts/openplan-reexport/vitest.config.mjs"
echo "✓ wrote $(ls "$OK3D_OUT_DIR"/*.json | wc -l | tr -d ' ') files from OpenPlan3D $(git -C "$OPENPLAN3D_DIR" rev-parse --short HEAD)"
# The iOS importer reads the same files (OpenKitchen3DTests/InteropTests.swift), with the files as sent.
ios="${OPENKITCHEN3D_IOS_DIR:-$here/../openkitchen3d-ios}/OpenKitchen3DTests/Fixtures"
if [[ -d "$ios" ]]; then
  rm -rf "$ios/openplan" && mkdir -p "$ios/openplan"
  cp "$OK3D_OUT_DIR"/*.json "$ios/openplan/"
  for name in ios-sample-kitchen roundtrip-web-na-u-kitchen; do cp "$OK3D_SOURCE_DIR/$name.openplan3d.json" "$ios/openplan/$name--sent.json"; done
  echo "✓ copied to $ios/openplan"
fi
(cd "$here" && npx vitest run tests/openplan-return.test.ts)
