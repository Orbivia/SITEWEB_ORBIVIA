"""Independent user timer. Never reads messages or connects to IMAP."""
import json
import sqlite3
import subprocess
import time
from pathlib import Path

DB = Path.home() / 'orbivia-print/workflow/imap-stage/live-quarantine/state.sqlite'
STATE = Path.home() / '.local/state/orbivia-print/monitor.json'


def health(props, now):
    if props.get('Result') != 'success':
        return 'Échec du collecteur'
    end = int(props.get('ExecMainExitTimestampMonotonic', 0)) / 1e6
    if not end or now - end > 900:
        return 'Aucune collecte terminée depuis 15 min'
    return ''


def check(db, state, inspect, notify):
    old = json.loads(state.read_text()) if state.exists() else {}
    cursor = old.get('cursor', 0)
    count = refused = 0
    try:
        issue = inspect()
        conn = sqlite3.connect(db.as_uri() + '?mode=ro', uri=True, timeout=3)
        try:
            last, count, refused = conn.execute(
                """SELECT max(rowid), count(*),
                count(CASE WHEN status NOT LIKE 'QUARANTAINE%' THEN 1 END)
                FROM messages WHERE rowid > ?""", (cursor,)).fetchone()
            cursor = last or cursor
        finally:
            conn.close()
    except (OSError, sqlite3.Error, subprocess.SubprocessError, ValueError):
        issue = 'Surveillance indisponible'
    notes = []
    if issue != old.get('issue', ''):
        notes.append(issue or 'Collecte rétablie')
    if count:
        notes.append(f'{count} message(s) à vérifier, dont {refused} hors quarantaine standard')
    if notes:
        notify(' · '.join(notes))
    state.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    tmp = state.with_suffix('.tmp')
    tmp.write_text(json.dumps(dict(issue=issue, cursor=cursor)))
    tmp.replace(state)


def inspect():
    text = subprocess.check_output(
        ['systemctl', 'show', 'orbivia-print-imap.service', '-p', 'Result',
         '-p', 'ExecMainExitTimestampMonotonic'], text=True, timeout=5)
    return health(dict(line.split('=', 1) for line in text.splitlines()), time.monotonic())


def notify(note):
    print(note, flush=True)
    subprocess.run(['notify-send', 'Orbivia Print', note], check=True, timeout=8)


if __name__ == '__main__':
    check(DB, STATE, inspect, notify)
