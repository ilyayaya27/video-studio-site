#!/usr/bin/env python3
"""Explicit operator command: install the verified ARM64 private test release on music-pi."""
import argparse,datetime,hashlib,html,json,os,pathlib,secrets,shlex,subprocess,sys,tempfile
root=pathlib.Path(__file__).resolve().parent.parent
parser=argparse.ArgumentParser();parser.add_argument('--archive',required=True,type=pathlib.Path);parser.add_argument('--release',required=True)
args=parser.parse_args()
if len(args.release)!=40 or any(c not in '0123456789abcdef'for c in args.release):raise SystemExit('Release must be the complete Git SHA')
archive=args.archive.resolve()
if not archive.is_file():raise SystemExit('Deployment archive not found')
ssh=['ssh','-o','BatchMode=yes','-o','ConnectTimeout=12','-i',str(pathlib.Path.home()/'.ssh/id_ed25519_orangepi'),'root@100.97.1.111']
remote_dir='/srv/music/eyecatcher/releases/'+args.release
subprocess.run(ssh+['mkdir -p '+shlex.quote(remote_dir)],check=True)
hash_value=hashlib.sha256()
with archive.open('rb')as f:
    for block in iter(lambda:f.read(1024*1024),b''):hash_value.update(block)
remote_archive=remote_dir+'/application.oci.tar'
existing=subprocess.run(ssh+['sha256sum '+shlex.quote(remote_archive)],capture_output=True,text=True,timeout=30)
if existing.returncode or existing.stdout.split()[0]!=hash_value.hexdigest():
    print('Transferring verified ARM64 deployment archive…',flush=True)
    subprocess.run(['scp','-q','-o','BatchMode=yes','-i',str(pathlib.Path.home()/'.ssh/id_ed25519_orangepi'),str(archive),'root@100.97.1.111:'+remote_archive],check=True)
else:
    print('Existing ARM64 archive on music-pi passed SHA-256 verification.',flush=True)
token=secrets.token_urlsafe(32)
origin='https://music-pi.tailc44843.ts.net:8447'
files={name:(root/'deploy'/name).read_text()for name in ['eyecatcher.network','eyecatcher-db.container','eyecatcher-app.container','eyecatcher-db-backup.sh','eyecatcher-backup.service','eyecatcher-backup.timer']}
payload={'release':args.release,'archive':remote_dir+'/application.oci.tar','archive_sha256':hash_value.hexdigest(),'origin':origin,'setup_sha256':hashlib.sha256(token.encode()).hexdigest(),'setup_expires':(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=24)).isoformat(),'files':files}
print('Installing only eyecatcher services, private HTTPS and encrypted backup…',flush=True)
result=subprocess.run(ssh+['python3 -c '+shlex.quote((root/'deploy/remote-install.py').read_text())],input=json.dumps(payload),capture_output=True,text=True,timeout=600)
if result.returncode:
    print('Installation did not complete. Safe diagnostic:',result.stderr[-1000:],file=sys.stderr);raise SystemExit(1)
receipt=json.loads(result.stdout)
(root/'docs/verification/deployment.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2))
# The random bootstrap token is sent only to this owner-readable local handoff, never chat/CLI/source.
link=origin+'/admin/setup#token='+token
handoff_dir=pathlib.Path.home()/'.local/share/eyecatcher'
handoff_dir.mkdir(parents=True,exist_ok=True,mode=0o700)
handoff_dir.chmod(0o700)
handoff=handoff_dir/'admin-setup.html'
text='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="refresh" content="0;url='+html.escape(link,quote=True)+'"><title>eyecatcher — настройка доступа</title><a href="'+html.escape(link,quote=True)+'">Открыть одноразовую настройку админки</a></html>'
with tempfile.NamedTemporaryFile(mode='w',encoding='utf-8',dir=handoff_dir,delete=False) as file:
    file.write(text)
os.replace(file.name,handoff)
print(json.dumps({'status':receipt['status'],'url':origin,'release':args.release,'admin_setup_local_file':str(handoff),'real_payments':False},ensure_ascii=False))
