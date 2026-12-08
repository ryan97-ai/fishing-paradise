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
  });
  await page.clock.install({time:new Date('2026-01-01T12:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T12:00:05Z'));
  expect((await page.goto('/fishing-paradise/')).status()).toBe(200);
  await page.clock.runFor(32);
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
  for (let i=0; i<25 && !(await title(page).innerText()).includes('提竿'); i++) await page.clock.runFor(250);
  await expect(title(page)).toHaveText('立即提竿！');
}

test('啟動、教學、畫質切換與返回首頁', async ({page}) => {
  await expect(page.getByRole('heading',{name:'悠然釣境',exact:true})).toBeVisible();
  await expect(page.locator('#game-canvas')).toBeVisible();
  await page.locator('#btn-start-tutorial').click();
  await expect(page.getByRole('dialog',{name:'垂釣操作教學'})).toBeVisible();
  await page.locator('#btn-close-tutorial').click();
  await expect(page.locator('#tutorial-modal')).toBeHidden();
  await page.locator('.quality-btn[data-quality="low"]').click();
  await start(page);
  await expect(page.locator('#btn-hud-quality')).toHaveText('畫質：低');
  await page.locator('#btn-hud-quality').click();
  await expect(page.locator('#btn-hud-quality')).toHaveText('畫質：高');
  await page.locator('#btn-back-home').click();
  await expect(page.locator('#start-screen')).toBeVisible();
});

test('蓄力、落水、提竿、控制張力、魚獲結算', async ({page,isMobile}) => {
  await start(page);
  const controls = await input(page,isMobile);
  try {
    await cast(page,controls);
    await controls.down();
    await page.clock.runFor(32);
    await controls.up();
    await expect(page.locator('#fight-hud')).toBeVisible();
    let held = false;
    for (let i=0; i<150; i++) {
      const state = await page.evaluate(() => ({
        result: !document.querySelector('#result-modal').classList.contains('is-hidden'),
        tension: parseFloat(document.querySelector('#tension-fill').style.width),
      }));
      if (state.result) break;
      if (!held && state.tension < 42) { await controls.down(); held = true; }
      else if (held && state.tension > 64) { await controls.up(); held = false; }
      await page.clock.runFor(160);
    }
    if (held) await controls.up();
    await expect(page.getByRole('dialog',{name:'成功捕獲！'})).toBeVisible();
    await expect(page.locator('#result-species')).not.toHaveText('—');
    await expect(page.locator('#hud-catch-count')).toHaveText('1');
    expect(Number(await page.locator('#hud-coins').innerText())).toBeGreaterThan(0);
    await page.locator('#btn-result-continue').click();
    await expect(title(page)).toHaveText('長按拋竿');
  } finally { await controls.close(); }
});

test('錯過提竿時機會失敗，且可以重新拋竿', async ({page,isMobile}) => {
  await start(page);
  const controls = await input(page,isMobile);
  try {
    await cast(page,controls);
    await page.clock.runFor(2500);
    await expect(page.getByRole('dialog',{name:'魚兒跑掉了'})).toBeVisible();
    await expect(page.locator('#hud-catch-count')).toHaveText('0');
    await page.locator('#btn-result-continue').click();
    await expect(title(page)).toHaveText('長按拋竿');
  } finally { await controls.close(); }
});

test('首頁與垂釣 HUD 截圖', async ({page},info) => {
  const capture = async name => {
    const path = info.outputPath(info.project.name + '-' + name + '.png');
    await page.screenshot({path, scale:'css'});
    await info.attach(name,{path,contentType:'image/png'});
  };
  await capture('home');
  await start(page);
  await capture('fishing');
});
