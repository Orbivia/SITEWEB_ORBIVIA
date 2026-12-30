"""Contrôler les blocs communs, ou les synchroniser avec python scripts/layout.py --write.
La première page de chaque groupe sert de modèle. Le HTML publié reste autonome.
"""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
legal = 'confidentialite mentions-legales conditions-prestations'.split()
services = ('conception-electronique systemes-embarques prototypage-produit '
            'impression-3d-lille accompagnement-reglementaire-ce').split()
hardware = ['projets/' + name for name in 'orbi panoptes luxohm capsule aegisrf photobooth videobook'.split()]
software = ['projets/' + name for name in 'la-suite sensorforge printleft wombly'.split()]
main = 'index realisations estimer-mon-projet contact 404 outils/index'.split()
groups = {'header': [legal, services, hardware + software],
          'footer': [main + legal + services, hardware, software]}

def check(write=False):
    for tag, sets in groups.items():
        pattern = re.compile(fr'<{tag}(?: [^>]*)?>.*?</{tag}>', re.S)
        for group in sets:
            for name in group:
                path = root / (name + '.html')
                html = path.read_bytes().decode()
                blocks = list(pattern.finditer(html))
                if len(blocks) != 1:
                    raise ValueError(f'{path} doit contenir un seul bloc {tag}')
                block = blocks[0]
                if name == group[0]:
                    template = block[0]
                else:
                    expected = template
                    # Le convertisseur STEP utilisé uniquement sur Print conserve son avis
                    # de licence dans le pied de page, sans ajouter un bloc au formulaire.
                    if tag == 'footer' and name == 'impression-3d-lille':
                        expected = template.replace('</nav>', '<a href="/js/vendor/occt-0.0.23/notice.html">Licences logicielles</a></nav>')
                    if block[0].splitlines() != expected.splitlines():
                        if not write:
                            raise ValueError(f'{name} — vérifier {tag} avec {group[0]} ou lancer python scripts/layout.py --write')
                        path.write_bytes((html[:block.start()] + expected + html[block.end():]).encode())

if __name__ == '__main__':
    check(sys.argv[1:] == ['--write'])
