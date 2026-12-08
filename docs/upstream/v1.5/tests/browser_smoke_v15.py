from playwright.sync_api import sync_playwright
from pathlib import Path
import mimetypes, json, base64, re, os

root = Path(__file__).resolve().parent.parent
out = root / 'test-output'
out.mkdir(exist_ok=True)
results = []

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

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or '/usr/bin/chromium', headless=True, args=['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'])
    for name, opts in [('desktop', dict(viewport={'width': 1440, 'height': 810})), ('mobile', dict(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2))]:
        page = browser.new_page(**opts)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        try:
            page.evaluate("""()=>{const m=new Map();Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})}""")
            page.set_content(build_inline_html())
            page.wait_for_function('typeof window.__observe === "function"', timeout=7000)
            page.wait_for_timeout(800)
            page.screenshot(path=str(out / f'Fishing-Paradise-V1.5-{name}-home.png'))

            # Enter fishing mode and verify basic cast.
            page.locator('#btn-start-game').click()
            page.wait_for_timeout(400)
            obs = page.evaluate('window.__observe()')
            assert obs['mode'] == 'fishing'
            assert obs['fishing']['viewMode'] == 'surface'
            if name == 'desktop':
                page.keyboard.down('Space'); page.wait_for_timeout(650)
                assert page.evaluate('window.__observe().fishing.phase') == 'CHARGING'
                page.keyboard.up('Space'); page.wait_for_timeout(1200)
                assert page.evaluate('window.__observe().fishing.phase') in ['WAITING', 'BITING']
            page.screenshot(path=str(out / f'Fishing-Paradise-V1.5-{name}-fishing.png'))
            results.append(name + ': fishing smoke PASS')

            # Return home via direct click (button lives inside settings details).
            page.evaluate("document.getElementById('btn-back-home').click()")
            page.wait_for_timeout(300)
            assert page.evaluate('window.__observe().mode') == 'home'

            # Enter spearfishing mode and fire one shot toward a visible fish.
            page.locator('#btn-start-spearfishing').click()
            page.wait_for_timeout(800)
            obs = page.evaluate('window.__observe()')
            assert obs['mode'] == 'spearfishing'
            fish = obs['spearFishPositions'][0]
            bb = page.locator('#game-canvas').bounding_box()
            page.mouse.move(bb['x'] + fish['x'], bb['y'] + fish['y'])
            page.mouse.down(); page.mouse.up()
            page.wait_for_timeout(1400)
            shot_count = page.evaluate('window.__observe().spear.shots')
            assert shot_count >= 1
            page.screenshot(path=str(out / f'Fishing-Paradise-V1.5-{name}-spearfishing.png'))
            if page.locator('#result-modal').is_visible():
                page.screenshot(path=str(out / f'Fishing-Paradise-V1.5-{name}-spear-catch.png'))
                page.locator('#btn-result-continue').click()
            results.append(name + ': spearfishing smoke PASS')
        except Exception as e:
            results.append(name + ': FAIL ' + str(e))
        results.append(name + ': page errors ' + str(errors))
        page.close()
    browser.close()

(root / 'tests' / 'results-v1.5.json').write_text(json.dumps(results, ensure_ascii=False, indent=2))
print('\n'.join(results))
if any('FAIL' in x or ('page errors' in x and not x.endswith('[]')) for x in results):
    raise SystemExit(1)
