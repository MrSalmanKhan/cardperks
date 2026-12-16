#!/usr/bin/env bash
# Gets a decrypted copy of the app's data through the "Data export" workflow:
# makes a fresh RSA key pair, starts the workflow with the public key, waits, downloads the encrypted
# files and decrypts them with the private key, which never leaves this machine.
# Usage: freshness/fetch-export.sh <empty-output-folder>      (needs gh with access to the repository, and openssl)
# Decrypt only (files already downloaded):  freshness/fetch-export.sh --decrypt <folder with private.pem, data.enc, key.enc>
set -euo pipefail
REPO=${REPO:-MrSalmanKhan/cardperks}
decrypt() {
  local d=$1
  openssl pkeyutl -decrypt -inkey "$d/private.pem" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -in "$d/key.enc" -out "$d/k.bin"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in "$d/data.enc" -out "$d/data.json" -pass "file:$d/k.bin"
  rm -f "$d/k.bin" "$d/data.enc" "$d/key.enc" "$d/private.pem"
  echo "$d/data.json"
}
if [ "${1:-}" = "--decrypt" ]; then decrypt "${2:?folder}"; exit 0; fi
OUT=${1:?usage: fetch-export.sh <empty-output-folder>}; mkdir -p "$OUT"; chmod 700 "$OUT"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 -out "$OUT/private.pem" 2>/dev/null
PUB=$(openssl pkey -in "$OUT/private.pem" -pubout | base64 -w0)
since=$(date -u -d '-1 minute' +%Y-%m-%dT%H:%M:%SZ)
gh api -X POST "repos/$REPO/actions/workflows/data-export.yml/dispatches" -f ref=main -f "inputs[public_key]=$PUB" >/dev/null
run=""
for i in $(seq 1 60); do
  sleep 5
  run=$(gh api "repos/$REPO/actions/workflows/data-export.yml/runs?event=workflow_dispatch&created=>=$since&per_page=1" --jq '.workflow_runs[0].id // empty')
  [ -n "$run" ] && break
done
[ -n "$run" ] || { echo "The export did not start" >&2; exit 1; }
for i in $(seq 1 120); do
  st=$(gh api "repos/$REPO/actions/runs/$run" --jq '.status + " " + (.conclusion // "")')
  case "$st" in completed\ success) break;; completed*) echo "Export run $run failed: $st (see Actions → Data export)" >&2; exit 1;; esac
  sleep 5
done
art=$(gh api "repos/$REPO/actions/runs/$run/artifacts" --jq '.artifacts[] | select(.name=="encrypted-export") | .id')
gh api "repos/$REPO/actions/artifacts/$art/zip" > "$OUT/export.zip"
(cd "$OUT" && unzip -oq export.zip && rm export.zip)
decrypt "$OUT"
