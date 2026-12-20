"""Build-time only: install the official runtime into an unpacked portable kit."""
from pathlib import Path
import hashlib,subprocess,tarfile,zipfile,re,os,json,sys
root=Path(__file__).resolve().parents[1]
cache=Path(sys.argv[1]).resolve()
release='26.15.1'
checks={'darwin-arm64':'61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515',
        'darwin-x64':'e03baed9ebdf74d98987bff133984d3546458ace517fe6669c6e995ff0c61a32',
        'win-x64':'d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e',
        'win-arm64':'41319cc1ed09ff2ec785fcc23343867d03e9479c5ebed3546a7fa50fb220729a'}
def sha(b):return hashlib.sha256(b).hexdigest()
def require(test):
 if not test:raise SystemExit('Release verification failed')
(cache/'gpghome').mkdir(mode=0o700,exist_ok=True)
subprocess.run(['gpgv','--homedir',str(cache/'gpghome'),'--keyring',str(cache/'pubring.kbx'),str(cache/'SHASUMS256.txt.sig'),str(cache/'SHASUMS256.txt')],check=True,capture_output=True)
catalog=dict(line.split()[::-1]for line in (cache/'SHASUMS256.txt').read_text().splitlines())
for kind,expected in checks.items():
 base=f'node-v{release}-{kind}'
 win=kind.startswith('win-')
 filename=base+('.zip' if win else '.tar.gz')
 src=cache/filename
 require(catalog.get(filename)==expected==sha(src.read_bytes()))
 out=root/'runtime'/kind
 out.mkdir(parents=True,exist_ok=True)
 if win:
  with zipfile.ZipFile(src) as archive:
   node,notice=[archive.read(base+'/'+n)for n in ('node.exe','LICENSE')]
 else:
  with tarfile.open(src) as archive:
   node,notice=[archive.extractfile(base+'/'+n).read() for n in ('bin/node','LICENSE')]
 exe=out/('node.exe'if win else 'node')
 exe.write_bytes(node)
 exe.chmod(0o755)
 (out/'LICENSE').write_bytes(notice)
 (out/'sha256.txt').write_text(sha(node)+'\n')
 print(kind,release,len(node),'verified')
