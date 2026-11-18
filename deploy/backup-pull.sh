#!/bin/bash
set -euo pipefail
umask 077
backup_target="$HOME/Backups/eyecatcher"
mkdir -p "$backup_target"
chmod 700 "$backup_target"
rsync -rt --chmod=F600,D700 --include='eyecatcher-*.sql.age' --exclude='*' \
  -e "ssh -o BatchMode=yes -o ConnectTimeout=12 -i $HOME/.ssh/id_ed25519_orangepi" \
  root@100.97.1.111:/srv/music/eyecatcher/backups/ "$backup_target/"
printf 'Encrypted eyecatcher backups synchronized.\n'
