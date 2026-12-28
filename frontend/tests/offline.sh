#!/bin/sh
# Run the browser tests with no network at all, except this computer itself (criterion 4.3).
# Needs root, and PostgreSQL through its socket. Example, from frontend/:
#   sudo --preserve-env=PATH,PEERLOOM_TEST_DATABASE_URL tests/offline.sh
set -eu
exec unshare --net sh -c '
  # The same as "ip link set lo up", which is not installed everywhere
  python3 -c "import fcntl, socket, struct; fcntl.ioctl(socket.socket(), 0x8914, struct.pack(\"16sH14x\", b\"lo\", 0x41))"
  if curl -s -m 3 -o /dev/null https://example.com || curl -s -m 3 -o /dev/null http://1.1.1.1; then
    echo "The network is not blocked"; exit 1
  fi
  echo "The network is blocked"
  user=${SUDO_USER:-$(id -un)}
  exec runuser -u "$user" --preserve-environment -- env HOME="$(getent passwd "$user" | cut -d: -f6)" npx playwright test "$@"
' sh "$@"
