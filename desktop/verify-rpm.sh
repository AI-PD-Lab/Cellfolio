#!/usr/bin/env bash
# Install in the official Fedora 44 base image for the host CPU. Only the RPM
# is mounted, read-only. No host files, sockets or credentials enter the test.
set -euo pipefail
rpm_path=$(realpath "$1")
test -f "$rpm_path"
image=registry.fedoraproject.org/fedora@sha256:e1afb06c0420343a45578049df3082360d0b1ca5e31f320d4bef3a4697f76aca
docker run --rm -i --mount "type=bind,src=$rpm_path,dst=/tmp/Cellfolio.rpm,readonly" "$image" /bin/bash -seu <<'CHECK'
set -o pipefail
dnf -y -q --setopt=install_weak_deps=False install /tmp/Cellfolio.rpm
rpm -q --qf 'Installed %{NAME} %{VERSION} for %{ARCH}\n' cellfolio
rpm --verify cellfolio
app=/opt/cellfolio
test -x "$app/Cellfolio"
test "$(stat -c '%u:%g:%a' "$app/chrome-sandbox")" = 0:0:4755
test -s /usr/share/applications/cellfolio.desktop
test -s /usr/share/mime/packages/cellfolio.xml
for bin in "$app/Cellfolio" "$app/resources/assistant/cellfolio_language.node" "$app/resources/science/CellfolioScience"; do
  ldd "$bin" > /tmp/linked
  if grep 'not found' /tmp/linked; then exit 1; fi
done
# Exercise both parts of the worker in addition to the desktop checks on the host.
printf '%s\n' '{"action":"catalog"}' '{"action":"image_catalog"}' > /tmp/checks
"$app/resources/science/CellfolioScience" </tmp/checks > /tmp/replies
test "$(grep -cF '"ok":true' /tmp/replies)" = 2
grep -qF 'fine_gray' /tmp/replies
grep -qF 'scan.kinetics' /tmp/replies
dnf -y -q remove cellfolio
test ! -e "$app/Cellfolio"
test ! -e /usr/share/applications/cellfolio.desktop
echo "Verified Fedora package, science libraries and removal on $(uname -m)"
CHECK
