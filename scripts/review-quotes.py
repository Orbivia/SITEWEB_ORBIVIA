"""Recette locale. Python, Playwright et Chromium. Aucun accès réseau."""
from pathlib import Path
import os
from urllib.parse import urlsplit, unquote
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://orbivia.test/'
SERVICES = ['conception-electronique.html', 'systemes-embarques.html', 'prototypage-produit.html']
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
            return route.fulfill(status=502,json={'ok':False})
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
        for i in range(3):
            key('Tab')
            link=links.nth(i)
            assert link.evaluate('a=>a===document.activeElement'),path
            assert link.evaluate("""a=>{
              const r=a.getBoundingClientRect();
              return r.left>=0 && r.right<=innerWidth && a.contains(document.elementFromPoint(r.x+10,r.y+r.height/2))
            }"""), (path,i,link.bounding_box())
        key('Escape')
        assert p.is_visible('summary:focus') and not links.first.is_visible(), path
        assert p.locator('#navigation > a').evaluate_all('links => links.map(a => a.pathname)')[:2]==['/accompagnement-reglementaire-ce.html','/impression-3d-lille.html'], path
        if mobile:
            key('Escape')
            assert p.is_visible('.menu:focus') and not p.is_visible('#navigation'), path
    print(len(PAGES), 'menus au clavier',p.viewport_size,flush=True)


def submit(p, kind, expected='confirmed', report=False):
    global response
    response=expected
    requests.clear()
    if kind=='fdm':
        assert p.is_visible('.upload-control')
        assert 'Choisir un fichier 3D' in p.inner_text('.upload-control')
        assert p.locator('#file').evaluate('el=>el.form.id')=='fdm-send'
        p.set_input_files('#file',dict(name='piece.step',mimeType='application/step',buffer=b'ISO-10303-21;END-ISO-10303-21;'))
        assert 'piece.step' in p.inner_text('#file-name')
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
    else:
        if not report:
            p.fill('#contact-message','Essai fictif du formulaire')
        p.fill('#contact-email','essai@example.invalid')
        p.click('#contact-submit')
        if expected=='confirmed':
            p.wait_for_function('document.querySelector("#contact-feedback").textContent.includes("TEST1234")')
            assert not p.is_visible('#contact-draft')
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
            assert p.url.endswith('#formulaire' if kind=='projet' else 'impression-3d-lille.html#fichier')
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
            p.goto(BASE+'impression-3d-lille.html')
            submit(p,'fdm',result)
    response='confirmed'
    print('Estimation R&D, audit, ECG, Photobooth, contact et erreurs OK',flush=True)

def palette_layout(p, expected_badges):
    assert p.locator('#palette .color-option>.color-discount').count()==expected_badges
    for badge in p.locator('#palette .color-option>.color-discount').all():
        position=badge.evaluate('el=>{const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect(),chip=el.parentElement.querySelector(".color-chip").getBoundingClientRect();return {top:r.top-p.top,right:p.right-r.right,bottom:r.bottom,chipTop:chip.top}}')
        assert 0<=position['top']<=6 and 0<=position['right']<=6 and position['bottom']<=position['chipTop']+1,position
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),p.viewport_size
    rects=p.locator('#palette .color-option').evaluate_all('els=>els.map(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,right:r.right,left:r.left}})')
    assert all(r['w']>=44 and r['h']>=44 and r['left']>=0 and r['right']<=p.viewport_size['width']+1 for r in rects), rects
    if p.viewport_size['width']<=720:
        columns=p.locator('#palette').evaluate('e=>getComputedStyle(e).gridTemplateColumns.split(" ").length')
        assert columns<=5, columns
        assert p.is_visible('.mobile-estimate')
        assert p.inner_text('#mobile-price')==p.inner_text('#headline')

def stock_color(p):
    p.goto(BASE+'impression-3d-lille.html#dimensions')
    assert p.inner_text('h1')=='Orbivia Print'
    assert p.inner_text('#viewlabel')=='APERÇU 3D'
    assert p.locator('.viewerhint').count()==0
    p.fill('#x','100')
    p.fill('#y','60')
    p.fill('#z','30')
    assert p.inner_text('#viewlabel')=='GABARIT INDICATIF'
    assert '100 × 60 × 30 mm' in p.inner_text('#viewinfo')
    p.fill('#qty','5')
    assert p.locator('#palette input[name=color]').count()==10
    palette_layout(p,2)
    assert '−10 %' in p.get_attribute('#palette input[value=noir]','aria-label')
    assert '−10 %' in p.get_attribute('#palette input[value=blanc]','aria-label')
    assert '−10 %' not in p.get_attribute('#palette input[value=jaune]','aria-label')
    assert p.locator('#palette input[value=noir]').is_checked()
    assert p.locator('#palette input[value=gris]').count()==0
    assert p.inner_text('#tintName')=='Noir (10101)'
    assert p.inner_text('#viewcolor')=='Noir'
    assert p.get_attribute('#palette label:has(input[value="noir"])','title')=='Noir (10101)'
    assert p.inner_text('#palette label:has(input[value="vert"]) .color-caption')=='Vert'
    p.click('#palette label:has(input[value="blanc"])')
    assert p.inner_text('#tintName')=='Blanc (10100)'
    assert p.inner_text('#viewcolor')=='Blanc'
    assert 'Blanc Jade (Jade White) · Réf. Bambu 10100' in p.input_value('#send-summary')
    p.click('#palette label:has(input[value="noir"])')
    assert 'PLA_Basic' in p.get_attribute('#material-tds','href')
    assert p.inner_text('#material-tds')=='Fiche technique PLA Basic · PDF ↗'
    p.click('#palette label:has(input[value="jaune"])')
    yellow=p.inner_text('#headline')
    assert '10400' in p.input_value('#send-summary')
    p.click('label:has([name="stock"][value="petg"])')
    assert p.locator('#palette input[name=color]').count()==3
    palette_layout(p,2)
    assert p.locator('#palette input[value=noir]').is_checked()
    assert p.locator('#palette input[value=jaune]').count()==0
    assert '30105' in p.input_value('#send-summary')
    assert 'PETG_Basic' in p.get_attribute('#material-tds','href')
    assert p.inner_text('#material-tds')=='Fiche technique PETG Basic · PDF ↗'
    assert '53' in p.inner_text('#headline')
    p.evaluate('window.__captureColorFrame=true')
    p.click('#palette label:has(input[value="blanc"])')
    assert '53' in p.inner_text('#headline')
    assert '30106' in p.input_value('#send-summary')
    assert p.inner_text('#tintName')=='Blanc (30106)'
    assert '−10 % noir/blanc' in p.inner_text('#message')
    assert '−4 % série' in p.inner_text('#message')
    # Un rendu opaque blanc est achromatique, quel que soit l'angle des faces.
    p.wait_for_function('window.__colorFrameStats && window.__colorFrameStats.opaque > 10')
    stats=p.evaluate('window.__colorFrameStats')
    assert stats['spread']<=2,stats
    p.click('label:has([name="stock"][value="pla"])')
    assert p.locator('#palette input[value=noir]').is_checked()
    assert p.inner_text('#headline')!=yellow
    assert '10101' in p.input_value('#send-summary')
    p.click('#palette label:has(input[value="perso"])')
    p.fill('#custom','RAL 5015')
    assert 'Sur devis' in p.inner_text('#headline')
    assert 'RAL 5015' in p.input_value('#send-summary')
    for material,count,first,code,tds in [('plaPure',4,'noir','17101','PLA_PURE'),('petgMatte',2,'blanc','35100','PETG_Matte'),('plaSilk',2,'or','13405','PLA_Silk')]:
        p.select_option('#material',material)
        assert p.locator('#palette input[name=color]').count()==count
        palette_layout(p,0)
        assert p.locator('#palette input[value='+first+']').is_checked()
        assert p.inner_text('#tintName')=={'noir':'Noir','blanc':'Blanc','or':'Or'}[first]+' ('+code+')'
        assert code in p.input_value('#send-summary')
        assert tds in p.get_attribute('#material-tds','href')
        assert p.inner_text('#material-tds')=='Fiche technique '+{'plaPure':'PLA Pure','petgMatte':'PETG Matte','plaSilk':'PLA Silk+'}[material]+' · PDF ↗'
        assert 'Sur devis' in p.inner_text('#headline')
        assert not p.is_visible('#tierBox')
        assert not p.is_visible('#stock-offer')
        assert p.input_value('#custom')==''
    p.select_option('#material','abs')
    assert p.locator('#palette input[name=color]').count()==1
    assert p.locator('#palette input[value=perso]').is_checked()
    assert p.inner_text('#tintName')=='À préciser'
    assert not p.is_visible('#material-tds-row')
    assert 'Sur devis' in p.inner_text('#headline')
    assert not p.is_visible('#tierBox')
    p.click('label:has([name="stock"][value="petg"])')
    p.fill('#x','10')
    p.fill('#y','10')
    p.fill('#z','10')
    p.fill('#qty','1')
    assert '12' in p.inner_text('#headline')
    assert 'Minimum de commande' in p.inner_text('#message')
    assert p.locator('#risk').evaluate('el=>el.closest("#panel")!==null')
    p.check('#risk')
    assert 'Sur devis' in p.inner_text('#headline')
    p.uncheck('#risk')
    p.fill('#qty','31')
    assert 'Sur devis' in p.inner_text('#headline')
    print('Palette par matière, références, TDS, tarif et blanc neutre OK',flush=True)

def critical_usage_flow(p):
    global response
    response='confirmed'
    requests.clear()
    p.goto(BASE+'impression-3d-lille.html#dimensions')
    p.fill('#x','100')
    p.fill('#y','60')
    p.fill('#z','30')
    assert 'HT' in p.inner_text('#headline')
    assert not p.locator('#risk').is_checked()
    assert p.locator('#risk').evaluate('el=>el.closest("#panel")!==null')
    p.click('#contact')
    assert p.is_visible('#fdm-send')
    p.check('#risk')
    assert p.inner_text('#headline')=='Sur devis'
    assert not p.is_visible('#tierBox')
    assert 'usage réglementé' in p.input_value('#send-summary')
    assert 'Estimation affichée' not in p.input_value('#send-summary')
    p.uncheck('#risk')
    assert 'HT' in p.inner_text('#headline')
    assert 'Estimation affichée' in p.input_value('#send-summary')
    p.check('#risk')
    p.fill('#send-email','essai@example.invalid')
    p.click('#send-go')
    p.wait_for_selector('#receipt')
    assert len(requests)==1
    assert b'usage r\xc3\xa9glement\xc3\xa9' in requests[0]
    assert b'Estimation affich' not in requests[0]
    print('Usage critique dans le panneau : retrait du prix, recap et soumission unique interceptée OK',flush=True)

def fixture_bambu(multi_plate=False):
    """Fixture synthétique OPC Bambu : deux objets 2×2 / 2×5 et composants externes."""
    from io import BytesIO
    from zipfile import ZipFile, ZIP_DEFLATED
    ns='http://schemas.microsoft.com/3dmanufacturing/core/2015/02'
    prod='http://schemas.microsoft.com/3dmanufacturing/production/2015/06'
    relns='http://schemas.openxmlformats.org/package/2006/relationships'
    reltype='http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel'
    def mesh(w,h,z):
        vertices=[[(float((i>>k)&1)-.5)*d for k,d in enumerate((w,h,z))] for i in range(8)]
        faces=[(0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)]
        triangles=[t for a,b,c,d in faces for t in ((a,b,c),(a,c,d))]
        return '<mesh><vertices>'+''.join(f'<vertex x="{x}" y="{y}" z="{z}"/>' for x,y,z in vertices)+'</vertices><triangles>'+''.join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a,b,c in triangles)+'</triangles></mesh>'
    def model(objects,build=''):
        return f'<model xmlns="{ns}" xmlns:p="{prod}" unit="millimeter"><resources>{objects}</resources><build>{build}</build></model>'
    def obj(i,content): return f'<object id="{i}" type="model">{content}</object>'
    def rel(*targets):
        return f'<Relationships xmlns="{relns}">'+''.join(f'<Relationship Type="{reltype}" Target="{p}" Id="rel{i}"/>' for i,p in enumerate(targets))+'</Relationships>'
    a,b='/3D/Objects/object_20.model','/3D/Objects/object_39.model'
    matrix='1 0 0 0 1 0 0 0 1'
    root=model(obj(2,f'<components><component p:path="{a}" objectid="1" transform="{matrix} 0 0 0"/></components>')+obj(4,f'<components><component p:path="{b}" objectid="3" transform="{matrix} 0 0 0"/></components>'),
               f'<item objectid="2" transform="{matrix} 151 128 2.04999995" printable="1"/><item objectid="4" transform="{matrix} 57 128 2.04999995" printable="1"/>')
    files={
        '_rels/.rels':rel('/3D/3dmodel.model'),
        '3D/_rels/3dmodel.model.rels':rel(a,b),
        '3D/3dmodel.model':root,
        a.lstrip('/'):model(obj(1,mesh(84,84,4.1))),
        b.lstrip('/'):model(obj(3,mesh(84,210,4.1))),
        'Metadata/plate_1.json':'{}',
        'Metadata/model_settings.config':'<config><object id="2"><part subtype="normal_part"><metadata key="extruder" value="1"/></part></object><object id="4"><part subtype="normal_part"><metadata key="extruder" value="1"/></part></object><plate><model_instance/><model_instance/></plate></config>'
    }
    if multi_plate:files['Metadata/plate_2.json']='{}'
    out=BytesIO()
    with ZipFile(out,'w',ZIP_DEFLATED) as z:
        for name,value in files.items():z.writestr(name,value)
    return out.getvalue()

def three_mf_flow(p):
    global response
    response='confirmed'
    requests.clear()
    p.goto(BASE+'impression-3d-lille.html#fichier')
    p.set_input_files('#file',dict(name='Gridfinity_synthetic_2x2_2x5.3mf',mimeType='model/3mf',buffer=fixture_bambu()))
    p.wait_for_function('document.querySelector("#fileinfo").textContent.includes("2 pièces")')
    p.wait_for_function('document.querySelector("#geometry-check").dataset.status !== "pending"')
    assert p.is_visible('#geometry-check')
    assert p.get_attribute('#geometry-check','data-status') in ('ok','warning','not_executed')
    assert p.inner_text('#qty-label')=='Quantité de lots du fichier'
    assert p.inner_text('#viewlabel')=='LOT 3D'
    assert '178 × 210 × 4.1 mm' in p.inner_text('#viewinfo')
    assert ' HT' in p.inner_text('#headline')
    assert p.inner_text('#tier-unit')=='Par lot HT'
    p.fill('#qty','3')
    assert '6 pièces au total' in p.inner_text('#message')
    summary=p.input_value('#send-summary')
    assert 'Quantité : 3' in summary
    assert '2 pièces par lot' in summary
    assert 'Pièces au total : 6' in summary
    assert 'Sur devis' in p.inner_text('#tierBox')
    assert 'NaN' not in p.inner_text('#tierBox')
    p.fill('#qty','16')
    assert p.inner_text('#headline')=='Sur devis'
    p.fill('#qty','1')
    p.click('#contact')
    p.fill('#send-email','essai@example.invalid')
    p.click('#send-go')
    p.wait_for_selector('#receipt')
    assert len(requests)==1
    assert b'filename="Gridfinity_synthetic_2x2_2x5.3mf"' in requests[0]
    assert 'Pièces au total : 2'.encode() in requests[0]
    p.goto(BASE+'impression-3d-lille.html#fichier')
    p.set_input_files('#file',dict(name='lot_multiplate.3mf',mimeType='model/3mf',buffer=fixture_bambu(True)))
    p.wait_for_function('document.querySelector("#fileinfo").textContent.includes("2 plateaux")')
    p.wait_for_function('document.querySelector("#geometry-check").dataset.status !== "pending"')
    assert p.inner_text('#viewlabel')=='LOT 3D'
    assert p.inner_text('#headline')=='Sur devis'
    assert 'Estimation affichée' not in p.input_value('#send-summary')
    print('3MF Bambu synthétique : aperçu, quantité de lots, plateaux et envoi simulé OK',flush=True)

def legacy_print_redirect(p):
    for anchor, value in [('#fichier','file'),('#dimensions','dims')]:
        p.goto(BASE+'devis-impression-3d.html?source=ancien'+anchor)
        p.wait_for_url(BASE+'impression-3d-lille.html?source=ancien'+anchor)
        assert p.locator('[name=mode]:checked').input_value()==value
        assert p.locator('link[rel=canonical]').get_attribute('href')=='https://orbivia.fr/impression-3d-lille.html'
    p.goto(BASE+'impression-3d-lille.html#fichier')
    p.evaluate("location.hash='#dimensions'")
    p.wait_for_function("document.querySelector('[name=mode]:checked').value==='dims'")
    p.evaluate("location.hash='#fichier'")
    p.wait_for_function("document.querySelector('[name=mode]:checked').value==='file'")
    print('Redirections historiques Print et ancres de mode OK',flush=True)

if __name__=='__main__':
    response='confirmed'
    requests=[]
    errors=[]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
        for width,height in [(360,800),(390,844),(1366,900)]:
            mobile=width<769
            p=browser.new_page(viewport=dict(width=width,height=height),service_workers='block',
                               reduced_motion='reduce',is_mobile=mobile,has_touch=mobile)
            p.route('**/*',offline)
            p.add_init_script('window.turnstile={render:(el,c)=>{c.callback("test");return 1},remove:()=>{}}')
            p.add_init_script("""
                const draw=WebGLRenderingContext.prototype.drawArrays;
                WebGLRenderingContext.prototype.drawArrays=function(...args){
                  draw.apply(this,args);
                  if(!window.__captureColorFrame||!document.querySelector('#palette input[value="blanc"]:checked'))return;
                  window.__captureColorFrame=false;
                  const w=this.drawingBufferWidth,h=this.drawingBufferHeight;
                  const pix=new Uint8Array(w*h*4);
                  this.readPixels(0,0,w,h,this.RGBA,this.UNSIGNED_BYTE,pix);
                  let spread=0,opaque=0;
                  for(let i=0;i<pix.length;i+=4){
                    if(pix[i+3]!==255)continue;
                    opaque++;
                    spread=Math.max(spread,Math.max(pix[i],pix[i+1],pix[i+2])-Math.min(pix[i],pix[i+1],pix[i+2]));
                  }
                  window.__colorFrameStats={spread,opaque};
                };
            """)
            p.set_default_timeout(6000)
            p.on('pageerror',lambda e: errors.append((p.url,str(e))))
            navigation(p,mobile)
            legacy_print_redirect(p)
            journeys(p,mobile)
            stock_color(p)
            critical_usage_flow(p)
            three_mf_flow(p)
            p.close()
        browser.close()
    assert not errors, errors
