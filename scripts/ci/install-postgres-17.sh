#!/usr/bin/env bash
# PostgreSQL 17, the locales and libfaketime, for the required database tests.
#
# The Ubuntu mirror decided whether a pull request passed (2026-12-28 to 30): the
# package lists came down at 104 kB/s, took 2 min 38 s, and five required jobs hit
# the four-minute limit on code that passed when it was run again. The packages
# are kept per runner image, so an ordinary run asks no mirror for anything.
#
#   install-postgres-17.sh key       print the cache key for this runner image
#   install-postgres-17.sh install   install from the kept packages, else from apt
#
# The next workflow step still refuses a missing or wrong PostgreSQL by itself.
set -euo pipefail

kept="${POSTGRES_DEBS_DIR:-$HOME/postgres-17-debs}"

if [ "${1:-}" = key ]; then
  # The image version is part of the key: the packages that are needed depend on
  # what the image already holds.
  echo "key=postgres-17-debs-${ImageOS:-own}-${ImageVersion:-none}"
  exit 0
fi
[ "${1:-}" = install ] || { echo "usage: $0 key|install" >&2; exit 2; }

ready() {
  [ -x /usr/lib/postgresql/17/bin/postgres ] &&
    dpkg-query -W -f='${Status}\n' locales libfaketime 2>/dev/null | grep -c 'ok installed' | grep -qx 2
}

if ! ready && compgen -G "$kept/*.deb" >/dev/null; then
  if sudo dpkg --install "$kept"/*.deb && ready; then
    echo "Installed from the kept packages."
  else
    echo "::warning::The kept PostgreSQL packages did not install; asking the mirror."
  fi
fi

if ! ready; then
  sudo install -d /usr/share/postgresql-common/pgdg
  sudo curl --fail --show-error --silent --retry 4 --retry-all-errors --max-time 30 \
    -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc \
    https://www.postgresql.org/media/keys/ACCC4CF8.asc
  . /etc/os-release
  echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" \
    | sudo tee /etc/apt/sources.list.d/pgdg.list >/dev/null
  # A silent mirror is dropped after 20 seconds and asked again.
  printf 'Acquire::Retries "4";\nAcquire::http::Timeout "20";\nAcquire::https::Timeout "20";\n' \
    | sudo tee /etc/apt/apt.conf.d/99-ask-again >/dev/null
  rm -rf "$kept"
  mkdir -p "$kept/partial"
  sudo apt-get update
  # libfaketime pins the server clock in home-game-alerts-postgres (2026-12-18).
  sudo apt-get --fix-broken --yes --no-install-recommends \
    -o Dir::Cache::Archives="$kept" -o APT::Keep-Downloaded-Packages=true \
    install postgresql-17 locales libfaketime
  sudo rm -rf "$kept/partial" "$kept/lock"
  sudo chown -R "$(id -u):$(id -g)" "$kept"
fi

sudo locale-gen en_US.UTF-8
