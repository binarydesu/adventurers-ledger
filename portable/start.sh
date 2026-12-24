#!/bin/sh
# Adventurer's Ledger - start script for Linux and macOS.
#
#   ./start.sh                 this computer only
#   ./start.sh --lan           other devices in your network may connect (unencrypted, see README.md)
#   ./start.sh --port 9000 --no-browser
#
# Uses an installed Node.js 22 or newer. If there is none, it downloads the official Node.js from
# nodejs.org into the "runtime" folder next to this script and verifies its SHA-256 checksum.
# Nothing is installed system-wide. Settings: optional file "ledger.env" (KEY=VALUE per line).
set -eu

ROOT=$(cd "$(dirname "$0")" && pwd)
NODE_MAJOR=26   # Node.js line that is downloaded when none is installed
MIN_MAJOR=22    # oldest Node.js line the app supports
LAN=0
NO_BROWSER=0
CLI_PORT=""

die() { echo "Error: $*" >&2; exit 1; }

while [ $# -gt 0 ]; do
	case "$1" in
		--lan) LAN=1 ;;
		--port) [ $# -ge 2 ] || die "--port needs a number"; CLI_PORT=$2; shift ;;
		--no-browser) NO_BROWSER=1 ;;
		-h|--help) sed -n '2,11p' "$0"; exit 0 ;;
		*) die "unknown option $1" ;;
	esac
	shift
done

# Settings from ledger.env
if [ -f "$ROOT/ledger.env" ]; then
	while IFS= read -r line || [ -n "$line" ]; do
		line=$(printf '%s' "$line" | tr -d '\r' | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
		case "$line" in ''|\#*) continue ;; esac
		key=${line%%=*}
		val=${line#*=}
		key=$(printf '%s' "$key" | sed 's/[[:space:]]*$//')
		val=$(printf '%s' "$val" | sed 's/^[[:space:]]*//; s/^"\(.*\)"$/\1/')
		case "$key" in ''|[!A-Z]*|*[!A-Z0-9_]*) continue ;; esac
		export "$key=$val"
	done < "$ROOT/ledger.env"
fi
[ -n "$CLI_PORT" ] && PORT=$CLI_PORT
case "${PORT:-8080}" in *[!0-9]*) die "invalid port ${PORT}" ;; esac
export PORT="${PORT:-8080}"
if [ "$LAN" = 1 ]; then export HOST=0.0.0.0; else export HOST="${HOST:-127.0.0.1}"; fi
export STORAGE_DIR="${STORAGE_DIR:-$ROOT/storage}"
export STATIC_DIR="$ROOT/client/dist"
export NODE_ENV=production

node_major() {
	"$1" -e 'process.stdout.write(process.versions.node.split(".")[0])' 2>/dev/null || echo 0
}

fetch() {
	if command -v curl >/dev/null 2>&1; then curl -fsSL --proto '=https' --tlsv1.2 "$1" -o "$2" || die "download failed: $1
       Check the internet connection, or install Node.js $MIN_MAJOR+ from https://nodejs.org and start again."
	elif command -v wget >/dev/null 2>&1; then wget -q --https-only "$1" -O "$2" || die "download failed: $1
       Check the internet connection, or install Node.js $MIN_MAJOR+ from https://nodejs.org and start again."
	else die "curl or wget is needed to download Node.js. Or install Node.js $MIN_MAJOR+ from https://nodejs.org."; fi
}

sha256() {
	if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1
	else shasum -a 256 "$1" | cut -d' ' -f1; fi
}

install_node() {
	case "$(uname -s)" in Linux) os=linux ;; Darwin) os=darwin ;; *) die "unsupported system $(uname -s); please install Node.js $MIN_MAJOR+ yourself" ;; esac
	case "$(uname -m)" in x86_64|amd64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) die "unsupported CPU $(uname -m); please install Node.js $MIN_MAJOR+ yourself" ;; esac
	mkdir -p "$ROOT/runtime"
	if [ -f "$ROOT/runtime-pins/node-version.txt" ] && [ -f "$ROOT/runtime-pins/SHASUMS256.txt" ]; then
		# Release packages carry the expected version and checksums, so a changed download is detected.
		version=$(tr -d '[:space:]' < "$ROOT/runtime-pins/node-version.txt")
		sums="$ROOT/runtime-pins/SHASUMS256.txt"
		echo "Node.js $MIN_MAJOR+ not found. Downloading portable Node.js $version from nodejs.org ..."
	else
		echo "Node.js $MIN_MAJOR+ not found. Downloading the current Node.js $NODE_MAJOR LTS from nodejs.org ..."
		fetch https://nodejs.org/dist/index.json "$ROOT/runtime/index.json"
		# One release per line after splitting at "{" (works whatever the file's line breaks are).
		version=$(tr '{' '\n' < "$ROOT/runtime/index.json" | grep "^\"version\":\"v$NODE_MAJOR\." | grep -v '"lts":false' | head -n 1 | sed -E 's/^"version":"(v[0-9.]+)".*/\1/')
		rm -f "$ROOT/runtime/index.json"
		[ -n "$version" ] || die "no Node.js $NODE_MAJOR LTS release found"
		fetch "https://nodejs.org/dist/$version/SHASUMS256.txt" "$ROOT/runtime/SHASUMS256.txt"
		sums="$ROOT/runtime/SHASUMS256.txt"
	fi
	case "$version" in v[0-9]*.[0-9]*.[0-9]*) ;; *) die "unexpected Node.js version '$version'" ;; esac
	file="node-$version-$os-$arch.tar.gz"
	expected=$(awk -v f="$file" '$2 == f { print $1 }' "$sums")
	[ -n "$expected" ] || die "no checksum for $file"
	fetch "https://nodejs.org/dist/$version/$file" "$ROOT/runtime/$file"
	actual=$(sha256 "$ROOT/runtime/$file")
	if [ "$actual" != "$expected" ]; then
		rm -f "$ROOT/runtime/$file"
		die "checksum mismatch for $file; the download was deleted"
	fi
	rm -rf "$ROOT/runtime/node" "$ROOT/runtime/node-$version-$os-$arch"
	tar -xzf "$ROOT/runtime/$file" -C "$ROOT/runtime"
	mv "$ROOT/runtime/node-$version-$os-$arch" "$ROOT/runtime/node"
	rm -f "$ROOT/runtime/$file" "$ROOT/runtime/SHASUMS256.txt"
	echo "Portable Node.js $version is ready in $ROOT/runtime/node"
}

NODE=""
if [ -x "$ROOT/runtime/node/bin/node" ] && [ "$(node_major "$ROOT/runtime/node/bin/node")" -ge "$MIN_MAJOR" ]; then
	NODE="$ROOT/runtime/node/bin/node"
elif command -v node >/dev/null 2>&1 && [ "$(node_major node)" -ge "$MIN_MAJOR" ]; then
	NODE=$(command -v node)
else
	install_node
	NODE="$ROOT/runtime/node/bin/node"
fi

echo ""
echo "Adventurer's Ledger"
echo "  Data folder: $STORAGE_DIR"
cd "$ROOT"
"$NODE" server/index.js &
PID=$!
trap 'kill -TERM "$PID" 2>/dev/null; wait "$PID" 2>/dev/null; exit 0' INT TERM

i=0
healthy=0
while [ "$i" -lt 60 ]; do
	sleep 1
	kill -0 "$PID" 2>/dev/null || break
	if "$NODE" server/healthcheck.js; then healthy=1; break; fi
	i=$((i + 1))
done

if [ "$healthy" = 1 ]; then
	scheme=http
	[ -n "${TLS_CERT_FILE:-}" ] && scheme=https
	url="$scheme://localhost:$PORT/"
	echo ""
	echo "  Running at $url"
	if [ "$LAN" = 1 ]; then
		ips=$( (hostname -I 2>/dev/null || ipconfig getifaddr en0 2>/dev/null || true) | tr ' ' '\n' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | grep -v '^127\.' || true)
		for ip in $ips; do echo "  In your network: $scheme://$ip:$PORT/"; done
	fi
	echo "  First start: create the admin account in the browser."
	echo "  Stop: press Ctrl+C."
	echo ""
	if [ "$NO_BROWSER" = 0 ]; then
		if command -v xdg-open >/dev/null 2>&1; then xdg-open "$url" >/dev/null 2>&1 || true
		elif command -v open >/dev/null 2>&1; then open "$url" >/dev/null 2>&1 || true; fi
	fi
fi
wait "$PID"
