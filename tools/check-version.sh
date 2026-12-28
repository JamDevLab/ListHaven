#!/bin/sh
# Fails unless server, web app and Android app have the same version (and match the tag, if given).
# Usage: tools/check-version.sh [v1.2.3]
set -eu
server="$(sed -n 's/^version = "\(.*\)"/\1/p' backend/pyproject.toml)"
web="$(sed -n 's/^  "version": "\(.*\)",/\1/p' frontend/package.json)"
android="$(sed -n 's/.*versionName "\(.*\)"/\1/p' android/app/build.gradle)"
echo "server $server, web app $web, Android $android, tag ${1:-none}"
[ -n "$server" ] && [ "$server" = "$web" ] && [ "$server" = "$android" ] && [ "${1:-v$server}" = "v$server" ] ||
  { echo "Versions do not match" >&2; exit 1; }
