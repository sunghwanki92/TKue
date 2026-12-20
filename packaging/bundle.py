"""Build offline PC kits and a separate, source-only ZIP using an explicit manifest."""
from pathlib import Path
from hashlib import sha256
import argparse,zipfile,stat,os

root=Path(__file__).resolve().parents[1]
release='0.9.5-preview'
required='''
README.md START-HERE.txt RELEASE.md THIRD-PARTY.txt package.json package-lock.json
demo/README.md demo/badge.svg demo/steps.mjs
setup/guide.js setup/index.html setup/mobile-setup.png setup/style.css
web/app.js web/app.webmanifest web/icon.png web/index.html web/large.png web/ui.css web/worker.js
'''.split()
required += ['src/'+n+'.mjs' for n in 'cli installer launch lines onboarding protect readiness review server setup-server setup workspace workspaces'.split()]
required += ['tests/'+n+'.test.mjs' for n in 'launch network onboarding review'.split()]
source='''
.gitattributes .gitignore packaging/bundle.py packaging/node_runtime.py packaging/README.md
android/AndroidManifest.xml android/build.sh android/res/drawable/appmark.xml
android/res/drawable/small.xml android/res/values/appearance.xml android/res/mipmap-anydpi-v26/launcher.xml
'''.split()
source += ['android/src/com/tomkinice/tkue/'+n+'.java' for n in 'App Devices Host MainActivity OpenReview PairAddress ReviewLink Upgrade'.split()]
mac,windows='Start-Mac.command','Start-Windows.cmd'
deps_digest='2f700f5df1d93ade1679a62cda4fd53ab3930d7b637be139063de473f14a5826'
def require(x):
 if not x: raise SystemExit('Unexpected input. Refusing to package.')
def get(n):
 p=root/n
 require(p.is_file() and p.resolve()==p and p.stat().st_nlink==1)
 return p.read_bytes()
def dependencies():
 files=sorted(p.relative_to(root).as_posix() for p in (root/'node_modules').rglob('*') if p.is_file() and not p.name.startswith('.') and '.bin' not in p.parts)
 digest=sha256()
 for n in files:
  digest.update(n.encode()+b'\0'+sha256(get(n)).digest())
 require(digest.hexdigest()==deps_digest)
 return files
def binaries(osname):
 for arch in ('x64','arm64'):
  name='runtime/'+osname+'-'+arch+'/'
  binary=name+('node.exe' if osname=='win' else 'node')
  require(sha256(get(binary)).hexdigest()==get(name+'sha256.txt').decode().strip())
  yield from [binary,name+'LICENSE',name+'sha256.txt']
def build(kind,base,files):
 entries=sorted(required+files)
 require(len(entries)==len(set(n.lower() for n in entries)))
 out=base/f'Tkue-{kind}-{release}.zip'
 require(not out.exists() and not out.is_symlink())
 wanted={}
 with zipfile.ZipFile(out,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=5) as z:
  for n in entries:
   data=get(n)
   key='Tkue-PC/'+n
   mode=0o755 if n in (mac,'android/build.sh') or n.endswith('/node') else 0o644
   info=zipfile.ZipInfo(key,(2026,12,20,0,0,0))
   info.create_system=3
   info.external_attr=(stat.S_IFREG|mode)<<16
   z.writestr(info,data,compress_type=zipfile.ZIP_DEFLATED,compresslevel=5)
   wanted[key]=sha256(data).digest()
 with zipfile.ZipFile(out) as z:
  require(z.namelist()==list(wanted) and all(sha256(z.read(n)).digest()==h for n,h in wanted.items()))
 print(kind,len(entries),out.stat().st_size,flush=True)
 return sha256(out.read_bytes()).hexdigest()+'  '+out.name+'\n'
if __name__=='__main__':
 parser=argparse.ArgumentParser()
 parser.add_argument('destination',type=Path)
 base=parser.parse_args().destination.resolve()
 require(root not in (base,*base.parents))
 os.umask(0o077)
 base.mkdir(parents=True,exist_ok=True)
 require(not list(base.iterdir()))
 deps=dependencies()
 hashes=build('Windows',base,[windows]+deps+list(binaries('win')))
 hashes+=build('Mac',base,[mac]+deps+list(binaries('darwin')))
 hashes+=build('Source',base,[mac,windows]+source)
 (base/'SHA256SUMS.txt').write_text(hashes,encoding='ascii')
