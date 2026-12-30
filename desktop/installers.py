"""Build an installable Debian package."""
from pathlib import Path
import json, shutil, subprocess
version = json.loads((Path(__file__).resolve().parents[1] / 'package.json').read_text(encoding='utf-8'))['version']
out=Path('release')
pkg=out/'linux-deb'
opt=pkg/'opt/cellfolio'
shutil.copytree(out/'Cellfolio-linux-x64',opt,dirs_exist_ok=True)
opt.chmod(0o755)
for f in opt.rglob('*'):
 f.chmod(0o755 if f.is_dir() or (f.stat().st_mode & 0o111) else 0o644)
shutil.copyfile('desktop/app.png',opt/'cellfolio.png')
def write(rel,content):
 p=pkg/rel
 p.parent.mkdir(parents=True,exist_ok=True)
 p.write_text(content)
write('DEBIAN/control',f'''Package: cellfolio
Version: {version}
Architecture: amd64
Maintainer: Cellfolio Studio <studio@cellfolio.invalid>
Section: science
Priority: optional
Depends: libgtk-3-0 | libgtk-3-0t64, libnss3, libxss1, libxtst6, libgbm1, libasound2 | libasound2t64, libatk-bridge2.0-0 | libatk-bridge2.0-0t64, libdrm2, libxkbcommon0, libx11-6
Description: Offline scientific figure editor with local projects and MCP
''')
write('usr/share/applications/cellfolio.desktop','''[Desktop Entry]
Type=Application
Name=Cellfolio
Comment=Create scientific illustrations
Exec=/opt/cellfolio/Cellfolio %u
Icon=/opt/cellfolio/cellfolio.png
Terminal=false
Categories=Science;Graphics;
MimeType=x-scheme-handler/cellfolio;application/vnd.cellfolio+json;
''')
write('usr/share/mime/packages/cellfolio.xml','''<?xml version="1.0" encoding="UTF-8"?>
<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">
  <mime-type type="application/vnd.cellfolio+json">
    <comment>Cellfolio Project</comment>
    <sub-class-of type="application/json"/>
    <glob pattern="*.cellfolio"/>
  </mime-type>
</mime-info>
''')
subprocess.run(['dpkg-deb','--root-owner-group','-Zgzip','-z5','--build',str(pkg),str(out/'Cellfolio-Linux-amd64.deb')],check=True)
