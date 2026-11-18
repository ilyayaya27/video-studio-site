#!/usr/bin/env python3
"""Executed on music-pi via SSH stdin JSON. Never prints credentials or captured command output."""
import datetime,hashlib,json,os,pathlib,secrets,shutil,subprocess,sys,time,urllib.request,fcntl

def command(args, label, data=None, timeout=180, env=None):
    r=subprocess.run(args,input=data,capture_output=True,text=True,timeout=timeout,env=env)
    if r.returncode:raise RuntimeError(label+' failed (details intentionally not exported)')
    return r.stdout.strip()
def write(path, text, mode=0o600):
    p=pathlib.Path(path);p.parent.mkdir(parents=True,exist_ok=True);t=p.with_name(p.name+'.tmp')
    with open(t,'w')as f:f.write(text)
    t.chmod(mode);os.replace(t,p)
def probe(url):
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(url,timeout=6)as r:return r.status
    except Exception:return None
def wait_for(task, label, attempts=40):
    for _ in range(attempts):
        if task():return
        time.sleep(.5)
    raise RuntimeError(label+' did not become ready')
def status(unit):return command(['systemctl','is-active',unit],unit+' status')
def main():
    lock=open('/run/lock/eyecatcher-deploy.lock','w');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    payload=json.load(sys.stdin);release=payload['release']
    if len(release)!=40 or any(c not in '0123456789abcdef'for c in release):raise RuntimeError('Invalid release')
    archive=pathlib.Path(payload['archive']);expected=payload['archive_sha256']
    digest=hashlib.sha256()
    with archive.open('rb')as f:
        for block in iter(lambda:f.read(1024*1024),b''):digest.update(block)
    if digest.hexdigest()!=expected:raise RuntimeError('Archive checksum mismatch')
    root=pathlib.Path('/srv/music/eyecatcher');config=pathlib.Path('/etc/eyecatcher')
    root.mkdir(exist_ok=True);config.mkdir(mode=0o700,exist_ok=True);config.chmod(0o700)
    stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    backup=root/'deployment-backups'/stamp;backup.mkdir(parents=True,mode=0o700)
    files={'/etc/containers/systemd/eyecatcher.network':payload['files']['eyecatcher.network'],
      '/etc/containers/systemd/eyecatcher-db.container':payload['files']['eyecatcher-db.container'],
      '/etc/containers/systemd/eyecatcher-app.container':payload['files']['eyecatcher-app.container']}
    for target in [*files,'/etc/eyecatcher/application.env','/etc/eyecatcher/database.env']:
        p=pathlib.Path(target)
        if p.exists():shutil.copy2(p,backup/p.name)
    before=json.loads(command(['tailscale','serve','status','--json'],'read Tailscale config'))
    write(backup/'tailscale-serve.json',json.dumps(before))
    existing8447=before.get('TCP',{}).get('8447')
    if existing8447 and not any(v.get('Handlers',{}).get('/',{}).get('Proxy')=='http://127.0.0.1:3100'for k,v in before.get('Web',{}).items()if k.endswith(':8447')):raise RuntimeError('Port 8447 already belongs to another service')
    if not existing8447:
        listening=command(['ss','-H','-lnt'],'check ports')
        occupied={line.split()[3].rsplit(':',1)[-1] for line in listening.splitlines()}
        existing_app=subprocess.run(['systemctl','is-active','--quiet','eyecatcher-app.service']).returncode==0
        if '8447' in occupied or ('3100' in occupied and not existing_app):
            raise RuntimeError('A requested port is already in use')
    watched=['navidrome','octo-fiesta','yt-bridge','wave-web','mihomo','tailscaled','adguardhome','vaultwarden','searxng','zabbix-server']
    baseline={u:status(u+'.service')for u in watched}
    command(['podman','load','-i',str(archive)],'load verified ARM64 image',timeout=240)
    image='localhost/eyecatcher:sha-'+release
    info=json.loads(command(['podman','image','inspect',image],'inspect application image'))[0]
    if info.get('Architecture')!='arm64':raise RuntimeError('Application image must be ARM64')
    # Reuse an existing immutable PostgreSQL16 image ID, without retagging/pulling the image used by Zabbix.
    dbinfo=json.loads(command(['podman','image','inspect','docker.io/library/postgres:16-alpine'],'inspect existing PostgreSQL image'))[0]
    if dbinfo.get('Architecture')!='arm64':raise RuntimeError('PostgreSQL image must be ARM64')
    dbimage=dbinfo['Id']
    database_env=config/'database.env';application_env=config/'application.env'
    if application_env.exists():
        env=dict(line.split('=',1)for line in application_env.read_text().splitlines()if '='in line)
        connection=env['DATABASE_URL']
        from urllib.parse import urlparse,unquote
        password=unquote(urlparse(connection).password)
    else:
        password=secrets.token_urlsafe(32);owner_password=secrets.token_urlsafe(32)
        write(database_env,'POSTGRES_USER=postgres\nPOSTGRES_PASSWORD='+owner_password+'\nPOSTGRES_DB=postgres\n')
        connection='postgresql://eyecatcher:'+password+'@eyecatcher-db:5432/eyecatcher'
    write(application_env,'DATABASE_URL='+connection+'\nAPP_ORIGIN='+payload['origin']+'\nBOOKING_MODE=database\nADMIN_SETUP_TOKEN_SHA256='+payload['setup_sha256']+'\nADMIN_SETUP_EXPIRES_AT='+payload['setup_expires']+'\n')
    (root/'postgres').mkdir(mode=0o700,exist_ok=True)
    files['/etc/containers/systemd/eyecatcher-db.container']=files['/etc/containers/systemd/eyecatcher-db.container'].replace('docker.io/library/postgres:16-alpine',dbimage)
    files['/etc/containers/systemd/eyecatcher-app.container']=files['/etc/containers/systemd/eyecatcher-app.container'].replace('localhost/eyecatcher:REPLACE_RELEASE',image)
    for path,text in files.items():write(path,text,0o644)
    generator='/usr/lib/systemd/system-generators/podman-system-generator'
    command([generator,'--dryrun'],'validate Quadlet',timeout=30)
    command(['systemctl','daemon-reload'],'reload own unit definitions')
    command(['systemctl','start','eyecatcher-db.service'],'start isolated database')
    def db_ready():
        r=subprocess.run(['podman','exec','eyecatcher-db','pg_isready','-h','127.0.0.1','-U','postgres','-d','postgres'],capture_output=True)
        return r.returncode==0
    wait_for(db_ready,'PostgreSQL')
    role=command(['podman','exec','eyecatcher-db','psql','-U','postgres','-d','postgres','-Atc',"SELECT count(*) FROM pg_roles WHERE rolname='eyecatcher'"],'check application role')
    if role=='0':
        sql="CREATE ROLE eyecatcher LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '"+password.replace("'","''")+"';\n"
        command(['podman','exec','-i','eyecatcher-db','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],'initialize isolated role',data=sql)
    database=command(['podman','exec','eyecatcher-db','psql','-U','postgres','-d','postgres','-Atc',"SELECT count(*) FROM pg_database WHERE datname='eyecatcher'"],'check isolated database')
    if database=='0':command(['podman','exec','eyecatcher-db','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-c','CREATE DATABASE eyecatcher OWNER eyecatcher'],'create isolated database')
    invocation=['podman','run','--rm','--network','eyecatcher-internal','--env-file',str(application_env),image,'node']
    command(invocation+['scripts/migrate.mjs'],'run versioned migrations')
    command(invocation+['scripts/seed.mjs','--test-data'],'seed explicit test catalog')
    command(['systemctl','restart','eyecatcher-app.service'],'start only eyecatcher application')
    wait_for(lambda:probe('http://127.0.0.1:3100/api/health')==200,'application health',attempts=8)
    added=False;rollback_armed=False
    try:
        if not existing8447:
            subprocess.run(['systemctl','stop','eyecatcher-ingress-rollback.timer','eyecatcher-ingress-rollback.service'],capture_output=True)
            command(['systemd-run','--unit=eyecatcher-ingress-rollback','--on-active=120',shutil.which('tailscale'),'serve','--https=8447','off'],'arm rollback',timeout=15);rollback_armed=True
            command(['tailscale','serve','--bg','--yes','--https=8447','http://127.0.0.1:3100'],'add private HTTPS listener',timeout=30);added=True
        after=json.loads(command(['tailscale','serve','status','--json'],'verify Tailscale config'))
        for section in ['TCP','Web','AllowFunnel']:
            for key,value in before.get(section,{}).items():
                if after.get(section,{}).get(key)!=value:raise RuntimeError('Existing Tailscale mapping changed')
        if after.get('AllowFunnel',{})!=before.get('AllowFunnel',{}):raise RuntimeError('Funnel state changed')
        if probe(payload['origin']+'/api/health')!=200:raise RuntimeError('Private HTTPS health check failed')
        for unit in watched:
            if status(unit+'.service')!=baseline[unit]:raise RuntimeError('Existing service state changed')
        if probe('http://127.0.0.1:4533/ping')!=200 or probe('http://127.0.0.1:9091/')!=200:raise RuntimeError('Music probe failed')
        if rollback_armed:command(['systemctl','stop','eyecatcher-ingress-rollback.timer'],'disarm new-port rollback')
    except Exception:
        if added:subprocess.run(['tailscale','serve','--https=8447','off'],capture_output=True,timeout=15)
        raise
    write('/usr/local/sbin/eyecatcher-db-backup',payload['files']['eyecatcher-db-backup.sh'],0o700)
    write('/etc/systemd/system/eyecatcher-backup.service',payload['files']['eyecatcher-backup.service'],0o644)
    write('/etc/systemd/system/eyecatcher-backup.timer',payload['files']['eyecatcher-backup.timer'],0o644)
    command(['systemctl','daemon-reload'],'load dedicated backup units')
    command(['systemctl','enable','--now','eyecatcher-backup.timer'],'enable dedicated backup timer')
    command(['systemctl','start','eyecatcher-backup.service'],'create first encrypted backup',timeout=120)
    backups=sorted((root/'backups').glob('eyecatcher-*.sql.age'))
    result={'status':'verified','timestamp_utc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'release':release,'url':payload['origin'],'image':image,'image_id':info['Id'],'database_image_id':dbimage,'app_state':status('eyecatcher-app.service'),'db_state':status('eyecatcher-db.service'),'existing_services':baseline,'backup':str(backups[-1]),'backup_bytes':backups[-1].stat().st_size,'config_backup_directory':str(backup),'setup_ready':True,'real_payments':False}
    write(root/'deployment.json',json.dumps(result,ensure_ascii=False,indent=2))
    print(json.dumps(result,ensure_ascii=False))
if __name__=='__main__':
    try:main()
    except Exception as error:
        print(json.dumps({'status':'failed','stage':str(error)if isinstance(error,RuntimeError)else type(error).__name__}),file=sys.stderr);sys.exit(1)
