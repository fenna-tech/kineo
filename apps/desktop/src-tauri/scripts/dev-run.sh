#!/usr/bin/env bash
# Cargo runner for macOS (see ../.cargo/config.toml). Each rebuild of the dev app is
# ad-hoc signed with a new signature, so macOS asks for the keychain again. Signing it
# with a stable certificate lets "Always Allow" stick. Dev only: release signing and
# notarizing are set up separately and don't pass through here.
#   KINEO_DEV_SIGNING_IDENTITY  certificate to sign with (default: the first Apple
#                               Development, else Developer ID Application, in the keychain)
set -euo pipefail

binary="$1"
# Only the app itself; test binaries (cargo test) run as they are.
if [[ "$(basename "$binary")" == kineo ]]; then
  identity="${KINEO_DEV_SIGNING_IDENTITY:-}"
  if [[ -z "$identity" ]]; then
    identities="$(security find-identity -v -p codesigning 2>/dev/null || true)"
    identity="$(grep -m1 -o '"Apple Development: [^"]*"' <<<"$identities" ||
      grep -m1 -o '"Developer ID Application: [^"]*"' <<<"$identities" || true)"
    identity="${identity//\"/}"
  fi
  if [[ -n "$identity" ]]; then
    codesign --force --timestamp=none --identifier tech.fenna.kineo.dev --sign "$identity" "$binary" ||
      echo "dev-run: couldn't sign with \"$identity\"; the keychain may ask again after rebuilds." >&2
  else
    echo "dev-run: no signing certificate found; the keychain may ask again after rebuilds." >&2
  fi
fi
exec "$@"
