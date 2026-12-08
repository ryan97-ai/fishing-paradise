from pathlib import Path
import mimetypes, base64, re, json
from playwright.sync_api import sync_playwright

root = Path('/mnt/data/fp15')
out = root / 'test-output'
out.mkdir(exist_ok=True)

def build_inline_html():
    html = (root / 'index.html').read_text()
    def uri(f):
        mt = mimetypes.guess_type(f)[0] or 'application/octet-stream'
        return 'data:' + mt + ';base64,' + base64.b64encode(f.read_bytes()).decode()
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: '<style>' + (root / m[1]).read_text() + '</style>', html)
    def script(m):
        f = root / m[1]
        code = f.read_text()
        for image in (root / 'assets/images').glob('*'):
            code = code.replace('assets/images/' + image.name, uri(image))
        if f.name == 'fish-renderer.js':
            mapping = {img.stem: uri(img) for img in (root / 'assets/fish').glob('*.png')}
            code = code.replace("img.src='assets/fish/'+id+'.png'", 'img.src=(' + json.dumps(mapping) + ')[id]')
        return '<script>' + code + '</script>'
    html = re.sub(r'<script defer src="([^"]+)"></script>', script, html)
    return html

HTML = build_inline_html()
results = []

def run_case(name, viewport, mobile=False):
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
        page = browser.new_page(viewport=viewport, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.evaluate("""()=>{const m=new Map();Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})}""")
        page.set_content(HTML)
        page.wait_for_function('typeof window.__observe === "function"', timeout=7000)
        page.wait_for_timeout(1000)
        page.screenshot(path=str(out / f'Fishing-Paradise-V1.5-{name}-home.png'))

        page.locator('#btn-start-game').click(); page.wait_for_timeout(500)
        obs = page.evaluate('window.__observe()')
        results.append(f'{name}: start fishing mode={obs["mode"]}, view={obs["fishing"]["viewMode"]}')
        if not mobile:
            page.keyboard.down('Space'); page.wait_for_timeout(650); phase1 = page.evaluate('window.__observe().fishing.phase'); page.keyboard.up('Space'); page.wait_for_timeout(1200); phase2 = page.evaluate('window.__observe().fishing.phase')
            results.append(f'{name}: cast transition {phase1}->{phase2}')
        page.screenshot(path=str(out / f'Fishing-Paradise-V1.5-{name}-fishing.png'))

        page.evaluate("document.getElementById('btn-back-home').click()")
        page.wait_for_timeout(400)
        page.locator('#btn-start-spearfishing').click(); page.wait_for_timeout(900)
        obs = page.evaluate('window.__observe()')
        fish = obs['spearFishPositions'][0]
        bb = page.locator('#game-canvas').bounding_box()
        page.mouse.move(bb['x'] + fish['x'], bb['y'] + fish['y'])
        page.mouse.down(); page.mouse.up();
        page.wait_for_timeout(1200)
        spear = page.evaluate('window.__observe().spear')
        results.append(f'{name}: spearfishing shots={spear["shots"]}, catches={spear["catches"]}, oxygen={spear["oxygen"]}')
        page.screenshot(path=str(out / f'Fishing-Paradise-V1.5-{name}-spearfishing.png'))
        browser.close()
        results.append(f'{name}: page errors={errors}')

run_case('desktop', {'width': 1440, 'height': 810}, mobile=False)
run_case('mobile', {'width': 390, 'height': 844}, mobile=True)
(root / 'test-output' / 'v15-artifact-results.txt').write_text('\n'.join(results), encoding='utf-8')
print('\n'.join(results))
