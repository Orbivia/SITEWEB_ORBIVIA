"""Recette locale. Python, Playwright et Chromium. Aucun accès réseau."""
from pathlib import Path
import os
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://orbivia.test/'
SERVICES = ['conception-electronique.html', 'systemes-embarques.html', 'prototypage-produit.html',
            'accompagnement-reglementaire-ce.html', 'impression-3d-lille.html']
PAGES = sorted(str(f.relative_to(ROOT)) for f in ROOT.rglob('*.html') if '<header' in f.read_text() and 'veille-karate' not in f.parts)

# Le relais, l’anti-spam et les fichiers du site sont servis en mémoire.
# Aucune requête, même en cas d’erreur, n’est autorisée à sortir du navigateur.
def offline(route):
    req = route.request
    url = urlsplit(req.url)
    if url.path=='/js/delivery-config.mjs':
        key = '' if response=='disabled' else 'test'
        return route.fulfill(content_type='application/javascript', body=(
            "export const DELIVERY={endpoint:'https://orbivia.test/demande',siteKey:'"+key+"'};"))
    if req.method=='POST' and req.url==BASE+'demande':
        requests.append(req.post_data_buffer)
        if response=='offline':
            return route.abort()
        if response=='refused':
            return route.fulfill(status=400,json={'ok':False})
        return route.fulfill(json={'ok': True, 'ref':'  ' if response=='empty' else 'TEST1234-abcd'})
    if req.method=='GET' and url.netloc=='orbivia.test':
        path = (ROOT / unquote(url.path).lstrip('/')).resolve()
        if path.is_dir():
            path /= 'index.html'
        if path.is_relative_to(ROOT) and path.is_file():
            return route.fulfill(path=path)
    return route.abort()

def navigation(p, mobile):
    for path in PAGES:
        p.goto(BASE+path)
        key = p.keyboard.press
        if mobile:
            assert not p.is_visible('#navigation'), path
            p.focus('.menu')
            key('Enter')
            key('Tab')
        else:
            p.focus('.header .brand, .header .logo')
            key('Tab')
        assert p.is_visible('#navigation summary:focus'), path
        key('Space')
        links=p.locator('.services-links a')
        assert links.evaluate_all('links => links.map(a => a.pathname.slice(1))')==SERVICES
        for i in range(5):
            key('Tab')
            link=links.nth(i)
            assert link.evaluate('a=>a===document.activeElement'),path
            assert link.evaluate("""a=>{
              const r=a.getBoundingClientRect();
              return r.left>=0 && r.right<=innerWidth && a.contains(document.elementFromPoint(r.x+10,r.y+r.height/2))
            }"""), (path,i,link.bounding_box())
        key('Escape')
        assert p.is_visible('summary:focus') and not links.first.is_visible(), path
        if mobile:
            key('Escape')
            assert p.is_visible('.menu:focus') and not p.is_visible('#navigation'), path
    print(len(PAGES), 'menus au clavier',p.viewport_size,flush=True)


def submit(p, kind, expected='confirmed', report=False):
    global response
    response=expected
    requests.clear()
    if kind=='fdm':
        p.set_input_files('#file',dict(name='piece.step',mimeType='application/step',buffer=b'ISO-10303-21;END-ISO-10303-21;'))
        p.click('#contact')
        p.fill('#send-email','essai@example.invalid')
        assert not p.is_visible('#receipt')
        p.click('#send-go')
        if expected=='confirmed':
            p.wait_for_selector('#receipt')
            assert 'TEST1234' in p.inner_text('#reference')
        else:
            p.wait_for_selector('#mailFallback')
            assert not p.is_visible('#receipt')
            assert p.get_attribute('#mailFallback','href').startswith('mailto:')
            if expected in ('empty','offline'):
                assert not p.is_visible('#send-go')
                assert 'Vérifier auprès' in p.inner_text('#mailFallback')
    else:
        if not report:
            p.fill('#contact-message','Essai fictif du formulaire')
        p.fill('#contact-email','essai@example.invalid')
        p.click('#contact-submit')
        if expected=='confirmed':
            p.wait_for_selector('#contact-receipt')
            assert 'TEST1234-abcd' in p.inner_text('#contact-receipt-ref')
            assert not p.is_visible('#contact-form')
            assert not p.is_visible('#contact-draft')
        elif expected in ('empty','offline'):
            p.wait_for_function('document.querySelector("#contact-submit").hidden')
            assert not p.is_visible('#contact-receipt')
            assert not p.is_visible('#contact-draft')
            assert 'éviter les doublons' in p.inner_text('#contact-feedback')
        else:
            p.wait_for_selector('#contact-draft')
            assert 'transmise' not in p.inner_text('#contact-feedback')
            assert p.get_attribute('#contact-open-mail','href').startswith('mailto:')
            assert 'Essai fictif' in p.input_value('#contact-draft-text')
    if expected=='disabled':
        assert not requests
        return
    assert len(requests)==1
    assert b'name="kind"\r\n\r\n'+kind.encode()+b'\r\n' in requests[0]
    if kind=='fdm':
        assert b'filename="piece.step"' in requests[0] and b'END-ISO-10303-21;' in requests[0]
    if report:
        assert b'Prototype fictif' in requests[0]

def journeys(p,mobile):
    global response
    for start in ['index.html', *SERVICES]:
        for kind in ['projet', 'fdm']:
            p.goto(BASE+'index.html')
            if start in SERVICES:
                if mobile:
                    p.tap('.menu')
                p.click('#navigation summary')
                p.click(f'.services-links a[href="/{start}"]')
                assert p.url==BASE+start
            if start=='index.html':
                p.click('.hero-actions .button')
            else:
                if mobile:
                    p.tap('.menu')
                p.click('#navigation .nav-cta')
            assert p.url==BASE+'contact.html'
            assert not p.is_visible('#contact-form')
            assert p.is_visible('.direct-line a[href^="mailto:"]')
            p.click('.quote-paths a[href="#formulaire"]' if kind=='projet' else '.quote-paths a[href*="3d"]')
            assert p.url.endswith('#formulaire' if kind=='projet' else 'devis-impression-3d.html#fichier')
            submit(p,kind)
        print(start, 'projet et FDM OK',flush=True)

    for path in SERVICES[:-1]:
        p.goto(BASE+path)
        p.click('.service-actions .button')
        p.wait_for_selector('#project-context')
        assert p.is_visible('#contact-form')
        assert p.input_value('#project-reference')
    p.goto(BASE+'index.html')
    assert [t.split(' →')[0] for t in p.locator('.showcase-card h3').all_text_contents()] == ['Hertz Strike','Photobooth V2']
    p.click('.showcase-hertz')
    assert 'Hertz Strike' in p.inner_text('#dialog-title')
    p.keyboard.press('Escape')
    p.goto(BASE+'realisations.html')
    assert p.locator('.project-card').count()==34
    p.click('[data-filter="Logiciel"]')
    assert p.locator('.project-card').count()==4
    p.goto(BASE+'outils/')
    p.click('.orbivia-tool-item[href*="estimer-mon-projet"]')
    p.fill('#description','Prototype fictif de carte autonome')
    for field in ['stage','goal']:
        p.select_option('#'+field,index=1)
    p.click('#next')
    p.click('label:has([value="electronics"])')
    for field in ['softwareScope','complexity','constraints']:
        p.select_option('#'+field,index=1)
    p.click('#estimate-form [type="submit"]')
    p.click('#email')
    p.wait_for_selector('#quote-context')
    submit(p,'projet',report=True)

    p.goto(BASE+SERVICES[0])
    p.click('.service-actions a[href="#audit-pcb"]')
    p.click('#audit-pcb a')
    p.wait_for_selector('#project-context')
    assert 'Audit PCB' in p.inner_text('#project-context')
    submit(p,'projet')
    p.goto(BASE+SERVICES[0])
    p.click('.service-case')
    p.wait_for_selector('#project-dialog[open]')
    assert 'ECG Reader' in p.inner_text('#dialog-title')
    p.goto(BASE+SERVICES[-1])
    p.click('.service-case')
    assert 'PETG' in p.inner_text('main')
    p.click('main a[href*="impression-3d-lille"]')
    p.click('.print-actions .button')
    submit(p,'fdm')
    for result in ['confirmed','empty','refused','offline','disabled']:
        response=result
        p.goto(BASE+'contact.html#contact-form')
        submit(p,'contact',result)
        if result not in ('disabled','confirmed'):
            p.goto(BASE+'devis-impression-3d.html')
            submit(p,'fdm',result)
    response='confirmed'
    print('Estimation R&D, audit, ECG, Photobooth, contact et erreurs OK',flush=True)

if __name__=='__main__':
    response='confirmed'
    requests=[]
    errors=[]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
        for width,height in [(390,844),(1366,900)]:
            mobile=width<769
            p=browser.new_page(viewport=dict(width=width,height=height),service_workers='block',
                               reduced_motion='reduce',is_mobile=mobile,has_touch=mobile)
            p.route('**/*',offline)
            p.add_init_script('window.turnstile={render:(el,c)=>{c.callback("test");return 1},remove:()=>{}}')
            p.set_default_timeout(6000)
            p.on('pageerror',lambda e: errors.append((p.url,str(e))))
            navigation(p,mobile)
            journeys(p,mobile)
            p.close()
        browser.close()
    assert not errors, errors
