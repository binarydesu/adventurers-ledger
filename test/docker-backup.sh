#!/usr/bin/env bash
# Backup and restore with Docker, as docs/server/README.md says it: a user and the hardened container of docker-compose.yml, a
# copy of /data, an empty volume, and the copy back into it. Run: bash test/docker-backup.sh <image>
set -euo pipefail

image=${1:?"Usage: bash test/docker-backup.sh <image>"}
port=${PORT:-18080}
name=ledger-backup-test
work=$(mktemp -d)
clean () {
	docker rm -f "$name" >/dev/null 2>&1 || true
	docker volume rm "$name" >/dev/null 2>&1 || true
	rm -rf "$work"
}
trap clean EXIT
clean
mkdir "$work"

start () {
	docker run -d --name "$name" -p "127.0.0.1:$port:8080" -v "$name:/data" --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges:true "$image" >/dev/null
	wait_for_it
}
wait_for_it () {
	for _ in $(seq 1 30); do curl -fsS "http://127.0.0.1:$port/api/health" >/dev/null 2>&1 && return; sleep 1; done
	docker logs "$name"
	return 1
}
post () {
	curl -fsS -o /dev/null -H "X-Requested-With: ledger" -H "Content-Type: application/json" -d "$2" "http://127.0.0.1:$port$1"
}

start
token=$(docker exec "$name" cat /data/setup-token.txt)
account='"username": "gamemaster", "password": "gamemaster has a long passphrase"'
post /api/setup "{$account, \"token\": \"$token\"}"
docker cp "$name:/data" "$work/ledger-backup"

docker rm -f "$name" >/dev/null
docker volume rm "$name" >/dev/null
start
if post /api/login "{$account}" 2>/dev/null; then echo "The new volume is not empty"; exit 1; fi

docker stop "$name" >/dev/null
docker run --rm -u root --volumes-from "$name" -v "$work/ledger-backup:/backup:ro" "$image" sh -c "test -f /backup/users.json && rm -rf /data/* && cp -R /backup/. /data && chown -R node:node /data"
docker start "$name" >/dev/null
wait_for_it
post /api/login "{$account}"
echo "The restored server has the account"
