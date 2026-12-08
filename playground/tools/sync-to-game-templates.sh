#!/usr/bin/env bash
# Copy the Playground template and its packs into a checkout of
# spritemaker-ai/game-templates (the public, MIT-licensed home of the template).
# This folder is the source of truth; the game-templates copy is published from it.
#
#   tools/sync-to-game-templates.sh ~/git/game-templates
#
# Then review, commit and open a PR in game-templates as usual.
set -euo pipefail

dest="${1:?usage: sync-to-game-templates.sh <game-templates checkout>}"
here="$(cd "$(dirname "$0")/.." && pwd)"
packs="$here/../public/playground"

[ -d "$dest/.git" ] || { echo "$dest is not a git checkout" >&2; exit 1; }
[ -f "$packs/manifest.json" ] || { echo "no packs at $packs" >&2; exit 1; }

cp "$here/ROOT_README.md" "$dest/README.md"
cp "$here/LICENSE" "$dest/LICENSE"

target="$dest/playground"
rm -rf "$target"
mkdir -p "$target"
cp -R "$here/src" "$here/tools" "$target/"
cp "$here/index.html" "$here/README.md" "$here/LICENSE" "$target/"
# The production manifest goes out without internal details (the dev projects it ran in).
node -e '
  const fs = require("fs");
  const m = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
  delete m.projectId;
  for (const p of Object.values(m.projects ?? {})) delete p.id;
  m.$comment = "Every prompt and model used to make the packs in ./packs, generated with SpriteMaker.";
  fs.writeFileSync(process.argv[2], JSON.stringify(m, null, 2) + "\n");
' "$here/production-manifest.json" "$target/production-manifest.json"
cp -R "$packs" "$target/packs"
echo "synced to $target"
