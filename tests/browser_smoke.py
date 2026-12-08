from playwright.sync_api import sync_playwright
from pathlib import Path
import mimetypes, json, base64, re, os
root=Path(__file__).resolve().parent.parent; out=root/'test-output'; out.mkdir(exist_ok=True); results=[]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'])
 for name,opts in [('desktop',dict(viewport={'width':1440,'height':810})),('mobile',dict(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=2))]:
  page=b.new_page(**opts); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
  try:
   html=(root/'index.html').read_text()
   def uri(f):return 'data:'+mimetypes.guess_type(f)[0]+';base64,'+base64.b64encode(f.read_bytes()).decode()
   html=re.sub(r'<link rel="stylesheet" href="([^"]+)">',lambda m:'<style>'+ (root/m[1]).read_text()+'</style>',html)
   def script(m):
    f=root/m[1];code=f.read_text()
    for image in (root/'assets/images').glob('*'):code=code.replace('assets/images/'+image.name,uri(image))
    if f.name=='fish-renderer.js':code=code.replace("img.src='assets/fish/'+id+'.png'",'img.src=('+json.dumps({f.stem:uri(f) for f in (root/'assets/fish').glob('*.png')})+')[id]')
    if f.name=='main.js':code=code.replace('    global.requestAnimationFrame(gameLoop);\n  });','    global.__observe = () => engine.getSnapshot();\n    global.requestAnimationFrame(gameLoop);\n  });')
    return '<script>'+code+'</script>'
   html=re.sub(r'<script defer src="([^"]+)"></script>',script,html)
   # Test-only storage shim, since about:blank denies native localStorage.
   page.evaluate("""()=>{const m=new Map();Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}})}""")
   page.set_content(html);page.wait_for_function('typeof window.__observe === "function"',timeout=7000);page.wait_for_timeout(500)
   page.screenshot(path=str(out/f'Fishing-Paradise-V1.4.1-{name}-home.png'))
   page.locator('#btn-start-game').click();page.wait_for_timeout(400)
   page.screenshot(path=str(out/f'Fishing-Paradise-V1.4.1-{name}.png'))
   assert page.evaluate('window.__observe().phase')=='IDLE'; assert page.evaluate('window.__observe().viewMode')=='surface'
   results.append(name+': startup PASS')
   page.locator('.hud-settings summary').click();assert page.locator('#btn-hud-quality').is_visible();page.locator('#btn-hud-quality').click();assert not page.locator('.hud-settings').evaluate('(e)=>e.open')
   for v in ['underwater','split','surface']:
    page.locator('#btn-view').click();assert page.evaluate('window.__observe().viewMode')==v
    if v=='split': page.screenshot(path=str(out/f'Fishing-Paradise-V1.4.1-{name}-split.png'))
   page.locator('#btn-shop').click();assert page.locator('#shop-dialog').evaluate('(e)=>e.open');page.locator('#close-shop').click()
   page.locator('#btn-collection').click();assert page.locator('#collection-dialog').evaluate('(e)=>e.open');page.locator('#close-collection').click()
   results.append(name+': settings, views, shop, collection PASS')
   if name=='mobile':
    client=page.context.new_cdp_session(page); bb=page.locator('#main-action-btn').bounding_box(); x=bb['x']+bb['width']/2;y=bb['y']+bb['height']/2
    client.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]});page.wait_for_timeout(660);assert page.evaluate('window.__observe().phase')=='CHARGING';client.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
   else:
    page.keyboard.down('Space');page.wait_for_timeout(660);assert page.evaluate('window.__observe().phase')=='CHARGING';page.keyboard.up('Space')
   page.wait_for_function('window.__observe().phase === "WAITING"',timeout=6000)
   page.screenshot(path=str(out/f'Fishing-Paradise-V1.4.1-{name}-cast.png'))
   results.append(name+': cast PASS')
   page.wait_for_function('window.__observe().phase === "BITING"',timeout=20000)
   if name=='desktop':
    page.keyboard.press('Space');page.wait_for_function('window.__observe().phase === "FIGHTING"',timeout=3000)
    held=False
    for _ in range(450):
     s=page.evaluate('window.__observe()');phase=s['phase']
     if phase!='FIGHTING':break
     if s['tension']<39 and not held:page.keyboard.down('Space');held=True
     if s['tension']>69 and held:page.keyboard.up('Space');held=False
     page.wait_for_timeout(100)
    if held:page.keyboard.up('Space')
    phase=page.evaluate('window.__observe().phase');assert phase=='CAUGHT',phase
    page.screenshot(path=str(out/'Fishing-Paradise-V1.4.1-catch.png'))
    state=page.evaluate('window.__observe()'); assert state['stats']['bagCount']==1; coins=state['stats']['coins'];value=state['lastResult']['value'];page.locator('#btn-sell-catch').click();state=page.evaluate('window.__observe()');assert state['stats']['coins']==coins+value and state['stats']['bagCount']==0
    assert page.evaluate('FP.StorageSystem.load().coins')==coins+value
    results.append('desktop: bite, fight, catch, sell and storage serialization via test shim PASS')
   else:
    page.wait_for_function('window.__observe().phase === "FAILED"',timeout=7000);assert page.locator('#result-modal').is_visible();page.locator('#btn-result-continue').tap();assert page.evaluate('window.__observe().phase')=='IDLE'
    results.append('mobile: bite timeout, retry PASS')
  except Exception as e:
   results.append(name+': FAIL '+str(e)); print(results[-1],flush=True)
  results.append(name+': page errors and missing assets: '+str(errors));print(results,flush=True);page.close()
  (out/'fp141-test-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
 b.close()

if any('FAIL' in x or ('page errors' in x and not x.endswith('[]')) for x in results): raise SystemExit(1)
