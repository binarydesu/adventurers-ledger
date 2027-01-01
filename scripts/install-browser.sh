#!/usr/bin/env bash
# Installs the browser "$1" and its system packages on a runner of GitHub. This takes half a minute. Some runners get only
# about 150 KB/s from the nearest server with the packages. Then stop, and take another server.
set -u
browser=$1
seconds=${INSTALL_SECONDS:-120}

timeout --kill-after=10 "$seconds" npx playwright install --with-deps "$browser" && exit 0

echo "The installation failed or took more than $seconds seconds. Try again with another server."
sudo pkill apt-get
sleep 3
sudo dpkg --configure -a
[ -f /etc/apt/apt-mirrors.txt ] && sudo sed -i '/azure\|ec2/d' /etc/apt/apt-mirrors.txt && cat /etc/apt/apt-mirrors.txt
npx playwright install --with-deps "$browser"
