"""Check local HTML/CSS/JavaScript dependencies without a build or external packages."""
from html.parser import HTMLParser
from pathlib import Path
import re
import subprocess
import sys
from xml.etree import ElementTree
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, str(ROOT / "scripts/layout.py")], check=True)
files = [ROOT / p for p in subprocess.check_output(
    ['git', 'ls-files', '--cached', '--others', '--exclude-standard'], cwd=ROOT, text=True
).splitlines() if (ROOT / p).is_file()]
pages = {}
errors = []
checked = 0


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__()
        self.ids = set()
        self.canonical = None
        self.noindex = False
        self.main_links = set()
        self.in_main = False
        self.refs = []
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'main':
            self.in_main = True
        if self.in_main and tag == 'a' and attrs.get('href'):
            self.main_links.add(attrs['href'])
        if tag == 'link' and attrs.get('rel') == 'canonical':
            self.canonical = attrs.get('href')
        if tag == 'meta' and attrs.get('name') == 'robots':
            self.noindex |= 'noindex' in attrs.get('content', '').lower()
        if attrs.get('id'):
            self.ids.add(attrs['id'])
        for name in ('href', 'src', 'poster'):
            if attrs.get(name):
                self.refs.append(attrs[name])
        if attrs.get('srcset'):
            self.refs.extend(item.strip().split()[0] for item in attrs['srcset'].split(','))
        if tag == 'meta' and attrs.get('http-equiv', '').lower() == 'refresh':
            match = re.search(r'url=(.*)', attrs.get('content', ''), re.I)
            if match:
                self.refs.append(match[1].strip())

    def handle_endtag(self, tag):
        if tag == 'main':
            self.in_main = False


def check(source, ref, base=None):
    global checked
    url = urlsplit(ref)
    if url.netloc == 'orbivia.fr':
        url = url._replace(scheme='', netloc='', path=url.path or '/')
    if url.scheme or url.netloc or ref.startswith(('data:', 'blob:')):
        return
    target = (ROOT / unquote(url.path).lstrip('/') if url.path.startswith('/')
              else (base or source.parent) / unquote(url.path)) if url.path else source
    target = target.resolve()
    if target.is_dir():
        target /= 'index.html'
    checked += 1
    if not target.is_file():
        errors.append(f'{source.relative_to(ROOT)}: missing {ref}')
    elif url.fragment and target in pages and unquote(url.fragment) not in pages[target].ids:
        errors.append(f'{source.relative_to(ROOT)}: missing anchor {ref}')


public = [p for p in files if p.relative_to(ROOT).parts[0] not in ('tests', 'scripts', 'docs')]
for p in public:
    if p.suffix == '.html':
        pages[p.resolve()] = Page(p.read_text(encoding='utf-8'))
for p, page in pages.items():
    for ref in page.refs:
        check(p, ref)
for p in public:
    if p.suffix == '.css':
        for ref in re.findall(r'url\([\s\'"]*([^\)\'"\s]+)', p.read_text(encoding='utf-8')):
            check(p, ref)
    elif p.suffix in ('.js', '.mjs') and 'vendor' not in p.parts:
        # Project data uses paths relative to the site root, shared by root/nested pages.
        for ref in re.findall(r'[\'"]((?:\.\./|/)?img/[^\'"\s]+)[\'"]', p.read_text(encoding='utf-8')):
            check(p, ref, ROOT)

origin = 'https://orbivia.fr'
plan = pages[ROOT / 'plan-du-site.html']
sitemap = ElementTree.parse(ROOT / 'sitemap.xml')
locations = [node.text for node in sitemap.findall('{*}url/{*}loc')]
if len(locations) != len(set(locations)):
    errors.append('sitemap.xml: duplicate URL')
expected = set()
for path, page in pages.items():
    if page.noindex or re.fullmatch(r'google[0-9a-f]+\.html', path.name):
        continue
    route = '/' + path.relative_to(ROOT).as_posix().removesuffix('index.html')
    expected.add(origin + route)
    if page.canonical != origin + route:
        errors.append(f'{route}: missing or inconsistent canonical')
    if page is not plan and route not in plan.main_links:
        errors.append(f'plan-du-site.html: missing {route}')
for url in expected.symmetric_difference(locations):
    errors.append(f'sitemap.xml: check {url}')
test_path = ROOT / 'test-estimateur-impression-3d.html'
if not pages[test_path].noindex or any(test_path.name in ref for ref in plan.main_links):
    errors.append('Test estimator must stay noindex and outside the site plan')
if f'Sitemap: {origin}/sitemap.xml' not in (ROOT / 'robots.txt').read_text():
    errors.append('robots.txt: missing sitemap')
if errors:
    raise SystemExit('\n'.join(errors))
print(f'{len(pages)} HTML pages, {checked} local dependencies and anchors checked.')

print(f'{len(expected)} canonical URLs checked against sitemap.xml and plan-du-site.html.')
