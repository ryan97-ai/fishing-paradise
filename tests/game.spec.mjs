import {test, expect} from '@playwright/test';

let errors;
test.beforeEach(async ({page}) => {
  errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('requestfailed', req => errors.push(req.url() + ': ' + req.failure()?.errorText));
  page.on('response', res => { if (res.status() >= 400) errors.push(res.status() + ' ' + res.url()); });
  await page.addInitScript(() => {
    let seed = 827193;
    Math.random = () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296);
    const originalDraw = CanvasRenderingContext2D.prototype.drawImage;
    window.__fpTestDraws = {above: 0, underwater: 0, fish: 0};
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      if (image instanceof HTMLImageElement) {
        const src = image.getAttribute('src') || '';
        if (src.includes('/fish/')) window.__fpTestDraws.fish++;
        if (src.endsWith('morning_above_bg.jpg')) window.__fpTestDraws.above++;
        if (src.endsWith('morning_underwater_bg.jpg')) window.__fpTestDraws.underwater++;
      }
      return originalDraw.call(this, image, ...args);
    };
  });
  await page.clock.install({time:new Date('2026-01-01T12:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T12:00:05Z'));
  expect((await page.goto('/fishing-paradise/')).status()).toBe(200);
  await page.clock.runFor(96);
});
test.afterEach(async () => { expect(errors, '頁面、瀏覽器主控台、網路錯誤').toEqual([]); });

const action = page => page.locator('#main-action-btn');
const title = page => page.locator('#action-btn-title');
async function start(page) {
  await page.locator('#btn-start-game').click();
  await expect(title(page)).toHaveText('長按拋竿');
}
async function input(page, mobile) {
  if (!mobile) {
    return {down:() => page.keyboard.down('Space'), up:() => page.keyboard.up('Space'), close:async () => {}};
  }
  const client = await page.context().newCDPSession(page);
  const box = await action(page).boundingBox();
  if (!box) throw new Error('觸控按鈕未顯示');
  return {
    down:() => client.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]}),
    up:() => client.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]}),
    close:() => client.detach(),
  };
}
async function cast(page, controls) {
  await controls.down();
  await page.clock.runFor(350);
  await expect(page.locator('#power-gauge-wrap')).toBeVisible();
  expect(Number((await page.locator('#power-value-text').innerText()).replace('%',''))).toBeGreaterThan(15);
  await controls.up();
  await expect(title(page)).toHaveText('拋竿中');
  await page.clock.runFor(720);
  await expect(title(page)).toHaveText('收回釣線');
  for (let i=0; i<30 && !(await title(page).innerText()).includes('提竿'); i++) await page.clock.runFor(250);
  await expect(title(page)).toHaveText('立即提竿！');
}

const SAVE = 'fishing_paradise_save_v1';
const save = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), SAVE);
const number = async (page, selector) => Number(await page.locator(selector).innerText());
const gear = (page, name) => page.locator('.shop-row').filter({has:page.getByText(name,{exact:true})});
const draws = page => page.evaluate(() => ({...window.__fpTestDraws}));
const capture = async (page, info, name) => {
  const path = info.outputPath(info.project.name + '-' + name + '.png');
  await page.screenshot({path,scale:'css'});
  await info.attach(name,{path,contentType:'image/png'});
};

test('首頁、湖面遮蔽、三視角、設定與實際截圖', async ({page},info) => {
  await expect(page.locator('.edition')).toContainText('V1.5');
  await expect(page.locator('#start-screen')).toBeVisible();
  await expect.poll(async () => (await draws(page)).above).toBeGreaterThan(0);
  expect(await draws(page)).toMatchObject({underwater:0,fish:0});
  await capture(page,info,'home');
  await page.locator('#btn-start-tutorial').click();
  await expect(page.locator('#tutorial-modal')).toBeVisible();
  await page.locator('#btn-close-tutorial').click();
  await start(page);
  const view = page.locator('#btn-view');
  await expect(view).toHaveText('視角：水面');
  await page.clock.runFor(500);
  expect(await draws(page)).toMatchObject({underwater:0,fish:0});
  await capture(page,info,'surface');

  await view.click();
  await page.clock.runFor(180);
  await expect(view).toHaveText('視角：水下');
  const water = await draws(page);
  expect(water.underwater).toBeGreaterThan(0);
  expect(water.fish).toBeGreaterThan(0);
  await view.click();
  await page.clock.runFor(180);
  await expect(view).toHaveText('視角：剖面');
  expect((await draws(page)).fish).toBeGreaterThan(water.fish);
  await capture(page,info,'split');
  await view.click();
  await expect(view).toHaveText('視角：水面');
  const afterSwitch = await draws(page);
  await page.clock.runFor(200);
  expect(await draws(page)).toMatchObject({fish:afterSwitch.fish,underwater:afterSwitch.underwater});

  await view.click();
  await page.locator('.hud-settings summary').click();
  await expect(page.locator('#btn-hud-quality')).toBeVisible();
  await page.locator('#btn-hud-quality').click();
  await expect(page.locator('.hud-settings')).not.toHaveAttribute('open','');
  await page.locator('.hud-settings summary').click();
  await page.locator('#btn-back-home').click();
  await expect(page.locator('#start-screen')).toBeVisible();
  const home = await draws(page);
  await page.clock.runFor(200);
  expect(await draws(page)).toMatchObject({fish:home.fish,underwater:home.underwater});
  await start(page);
  await expect(view).toHaveText('視角：水面');
});

test('拋竿、提竿、搏鬥、捕獲、圖鑑、魚籠、出售與持久存檔', async ({page,isMobile},info) => {
  await page.locator('.quality-btn[data-quality="low"]').click();
  await start(page);
  const controls = await input(page,isMobile);
  const coins = await number(page,'#hud-coins');
  try {
    await cast(page,controls);
    await controls.down();
    await page.clock.runFor(32);
    await controls.up();
    await expect(page.locator('#fight-hud')).toBeVisible();
    let held = false;
    for (let i=0; i<205; i++) {
      const state = await page.evaluate(() => ({
        result: !document.querySelector('#result-modal').classList.contains('is-hidden'),
        tension: parseFloat(document.querySelector('#tension-fill').style.width)
      }));
      if (state.result) break;
      if (!held && state.tension < 42) { await controls.down(); held=true; }
      else if (held && state.tension > 64) { await controls.up(); held=false; }
      await page.clock.runFor(130);
    }
    if (held) await controls.up();
    await expect(page.locator('#result-modal')).toBeVisible();
    await expect(page.locator('#btn-sell-catch')).toBeVisible();
    await expect(page.locator('#hud-catch-count')).toHaveText('1');
    await capture(page,info,'catch');
  } finally { await controls.close(); }

  const species = await page.locator('#result-species').innerText();
  const caught = await save(page);
  expect(caught.coins).toBe(coins);
  expect(caught.bag).toHaveLength(1);
  expect(caught.catchCount).toBe(1);
  const item = caught.bag[0];
  expect(caught.encyclopedia[item.fishId].count).toBe(1);
  await page.locator('#btn-result-continue').click();
  await page.locator('#btn-collection').click();
  await expect(page.locator('#collection-dialog')).toBeVisible();
  await expect(page.getByText('魚類圖鑑 · 1/4')).toBeVisible();
  await expect(page.locator('#collection-content').getByText(species,{exact:true})).toBeVisible();
  await expect(page.getByText('魚籠 · 1 尾')).toBeVisible();
  await page.locator('#close-collection').click();

  await page.reload();
  await page.clock.runFor(64);
  await start(page);
  expect((await save(page)).bag).toEqual(caught.bag);
  await page.locator('#btn-collection').click();
  await page.locator('.bag-row button').click();
  await expect(page.getByText('魚籠 · 0 尾')).toBeVisible();
  await expect(page.getByRole('button',{name:/出售 .* 金幣/})).toHaveCount(0);
  await expect(page.getByText('魚類圖鑑 · 1/4')).toBeVisible();
  const sold = await save(page);
  expect(sold.coins).toBe(coins+item.value);
  expect(sold.bag).toHaveLength(0);
  expect(sold.encyclopedia).toEqual(caught.encyclopedia);
  const reopened = await page.context().newPage();
  try {
    await reopened.goto('/fishing-paradise/');
    await start(reopened);
    await expect(reopened.locator('#hud-coins')).toHaveText(String(sold.coins));
    await reopened.locator('#btn-collection').click();
    await expect(reopened.getByText('魚籠 · 0 尾')).toBeVisible();
    await expect(reopened.getByText('魚類圖鑑 · 1/4')).toBeVisible();
  } finally { await reopened.close(); }
});

test('釣具商店：金幣不足、買餌、切換裝備及重新載入', async ({page}) => {
  await start(page);
  await page.locator('#btn-shop').click();
  await expect(page.locator('#shop-dialog')).toBeVisible();
  const before = await number(page,'#hud-coins');
  await gear(page,'碳纖輕量竿').getByRole('button',{name:/購買/}).click();
  await expect(page.locator('#shop-message')).toContainText('金幣不足');
  expect((await save(page)).coins).toBe(before);
  await gear(page,'甜玉米粒').getByRole('button',{name:/購買/}).click();
  let state = await save(page);
  expect(state.coins).toBe(before-30);
  expect(state.baitInventory.corn).toBe(8);
  const equip = gear(page,'甜玉米粒').getByRole('button',{name:'裝備',exact:true});
  if (await equip.count()) await equip.click();
  await expect(gear(page,'甜玉米粒').getByRole('button',{name:'使用中'})).toBeDisabled();
  await page.locator('#close-shop').click();
  await expect(page.locator('#hud-bait-name')).toHaveText('甜玉米粒');
  await page.reload();
  await page.clock.runFor(64);
  await start(page);
  state = await save(page);
  expect(state.equippedBaitId).toBe('corn');
  expect(state.baitInventory.corn).toBe(8);
  await expect(page.locator('#hud-bait-name')).toHaveText('甜玉米粒');
});

test('錯過咬餌時機不發放獎勵且可重試', async ({page,isMobile}) => {
  await page.locator('.quality-btn[data-quality="low"]').click();
  await start(page);
  const controls = await input(page,isMobile);
  try {
    await cast(page,controls);
    await page.clock.runFor(2550);
    await expect(page.locator('#result-title')).toHaveText('魚兒跑掉了');
    await expect(page.locator('#btn-sell-catch')).toBeHidden();
    await expect(page.locator('#hud-catch-count')).toHaveText('0');
    await page.locator('#btn-result-continue').click();
    await expect(title(page)).toHaveText('長按拋竿');
  } finally { await controls.close(); }
});

test('四種魚紋理完整可解碼，圖鑑未解鎖剪影有實際像素', async ({page}) => {
  const assets = await page.evaluate(async () => Promise.all(FP.FISH_SPECIES.map(async fish => {
    const img = new Image();
    img.src = 'assets/fish/' + fish.id + '.png';
    await img.decode();
    return [fish.id,img.naturalWidth,img.naturalHeight];
  })));
  expect(assets.map(([id])=>id).sort()).toEqual(['carp','crucian','largemouth_bass','tilapia']);
  expect(assets.every(([,w,h])=>w>32&&h>32)).toBe(true);
  await start(page);
  await page.locator('#btn-collection').click();
  const nonEmpty = await page.locator('.collection-grid canvas').evaluateAll(items => items.map(c=> {
    const pixels = c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    return pixels.some((value,index)=>index%4===3&&value>0);
  }));
  expect(nonEmpty).toEqual([true,true,true,true]);
});

test('海洋魚獵：實際滑鼠或觸控命中、結算截圖、湖泊存檔獨立', async ({page,isMobile},info) => {
  await start(page);
  const initial = await save(page);
  expect(initial).not.toBeNull();
  const home = async () => {
    await page.locator('.hud-settings summary').click();
    await page.locator('#btn-back-home').click();
    await expect(page.locator('#start-screen')).toBeVisible();
  };
  await home();
  await page.locator('#btn-start-spearfishing').click();
  await expect(title(page)).toHaveText('發射魚槍');
  await expect(page.locator('#btn-shop')).toBeHidden();
  await expect(page.locator('#btn-collection')).toBeHidden();
  await expect(page.locator('#hud-catch-count')).toHaveText('0');
  await expect(page.locator('#hud-coins')).toHaveText('100%');
  await page.clock.runFor(850);
  expect(Number((await page.locator('#hud-coins').innerText()).replace('%',''))).toBeLessThan(100);
  await capture(page,info,'ocean');
  for (let attempt=0; attempt<8; attempt++) {
    if (await page.locator('#result-modal').isVisible()) break;
    const point = await page.evaluate(i => {
      const rect = document.querySelector('#game-canvas').getBoundingClientRect();
      const options = window.__observe().spearFishPositions.map(f => [rect.left+f.x,rect.top+f.y]).filter(([x,y]) =>
        document.elementFromPoint(x,y)?.id === 'game-canvas');
      return options[i % options.length] || null;
    },attempt);
    expect(point,'可見且未被 HUD 遮住的遊戲內魚群').not.toBeNull();
    const previous = await page.evaluate(() => window.__observe().spear.shots);
    if (isMobile) await page.touchscreen.tap(...point);
    else await page.mouse.click(...point);
    const current = await page.evaluate(() => window.__observe().spear.shots);
    expect(current).toBe(previous+1);
    await page.clock.runFor(1500);
  }
  await expect(page.locator('#result-modal')).toBeVisible();
  await expect(page.locator('#hud-catch-count')).toHaveText('1');
  await expect(page.locator('#btn-result-continue')).toHaveText('繼續魚獵');
  await expect(page.locator('#btn-sell-catch')).toBeHidden();
  await capture(page,info,'ocean-catch');
  await page.locator('#btn-result-continue').click();
  await expect(page.locator('#result-modal')).toBeHidden();
  await home();
  await start(page);
  await expect(page.locator('#btn-shop')).toBeVisible();
  await expect(page.locator('#btn-view')).toHaveText('視角：水面');
  expect(await save(page)).toEqual(initial);
});
