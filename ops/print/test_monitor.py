import sqlite3
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from monitor import health, check


class Monitor(unittest.TestCase):
    def test_alerts(self):
        self.assertTrue(health({'Result':'timeout'}, 1200))
        props = dict(Result='success', ExecMainExitTimestampMonotonic='1000000')
        self.assertTrue(health(props, 1200))
        self.assertFalse(health(props, 300))
        with TemporaryDirectory() as root:
            db, state = Path(root)/'db', Path(root)/'state'
            notes = []
            def run(issue=''):
                check(db, state, lambda:issue, notes.append)
            run()
            self.assertEqual(notes, ['Surveillance indisponible'])
            with sqlite3.connect(db) as con:
                con.execute('CREATE TABLE messages(status TEXT)')
                con.execute("INSERT INTO messages VALUES ('QUARANTAINE_OK'), ('TAILLE_HORS_LIMITE')")
            run()
            run()
            self.assertEqual(len(notes), 2)
            self.assertIn('2 message(s) à vérifier, dont 1', notes[-1])
            run('panne')
            run('panne')
            run()
            self.assertEqual(notes[2:], ['panne', 'Collecte rétablie'])
