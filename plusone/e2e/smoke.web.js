const { chromium } = require('playwright');
const S = process.argv[2] || __dirname; // screenshots go to <S>/shots
require('fs').mkdirSync(S + '/shots', { recursive: true });
(async () => {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  // Posters come from image.tmdb.org; behind a proxy, Chromium needs to be told about it.
  const b = await chromium.launch(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {});
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const errs = [];
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  const shot = async (n) => { await p.waitForLoadState('networkidle').catch(() => {}); await p.waitForTimeout(500); await p.screenshot({ path: `${S}/shots/${n}.png` }); console.log('shot', n); };
  const tap = async (sel) => { await p.getByText(sel, { exact: false }).filter({ visible: true }).first().click(); };
  await p.goto(`${process.env.BASE_URL || 'http://localhost:8099'}/`);
  await p.getByText('Who’s going tonight?').filter({ visible: true }).first().waitFor();
  await shot('1-home');
  // Open the film of the first group forming tonight (titles change weekly with TMDB data).
  const card = await p.getByRole('button', { name: / going$/ }).first().getAttribute('aria-label');
  const title = card.split(',')[0];
  await p.getByRole('button', { name: title, exact: true }).first().click();
  await p.getByText('Upper West Side', { exact: false }).filter({ visible: true }).first().waitFor();
  await shot('2-movie');
  // first hot chip on movie page
  await p.getByRole('button', { name: /going ·/ }).first().click();
  await p.getByText(/group(s)? going/).first().waitFor();
  await shot('3-showtime');
  await p.getByRole('button', { name: /’s group/ }).first().click();
  await p.getByText('Who’s going ·', { exact: false }).filter({ visible: true }).first().waitFor();
  await shot('4-group-before');
  await p.getByRole('button', { name: 'Join group' }).click();
  await p.getByText('Confirm your phone').filter({ visible: true }).first().waitFor();
  await shot('5-verify-phone');
  await p.getByLabel('Phone number').fill('2125550147');
  await p.getByRole('button', { name: 'Send code' }).click();
  await p.getByLabel('Verification code').fill('123456');
  await p.getByRole('button', { name: 'Confirm' }).click();
  await p.getByText('Scan your ID and take a selfie').filter({ visible: true }).first().waitFor();
  await shot('6-verify-id');
  await p.getByRole('button', { name: 'Scan ID' }).click();
  await p.getByText('Checking your ID').filter({ visible: true }).first().waitFor();
  await shot('7-verify-review');
  await p.getByText('You’re verified').filter({ visible: true }).first().waitFor({ timeout: 10000 });
  await shot('8-verified');
  await p.getByRole('button', { name: 'Continue' }).click();
  await p.getByText('Buy your ticket on AMC', { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 8000 });
  await shot('9-group-joined');
  await p.getByLabel('Your seat').fill('g10');
  await p.getByRole('button', { name: 'Post seat' }).click();
  await p.getByLabel('Message the group').fill('Hi all! Just joined.');
  await p.getByRole('button', { name: 'Send' }).click();
  await p.waitForTimeout(2200);
  await p.screenshot({ path: `${S}/shots/10-chat.png`, fullPage: true });
  console.log('shot 10-chat');
  await p.getByRole('button', { name: /Options for/ }).first().click();
  await p.getByText('Report', { exact: true }).filter({ visible: true }).first().waitFor();
  await shot('11-person-sheet');
  await p.getByText('Report', { exact: true }).filter({ visible: true }).first().click();
  await shot('12-report-reasons');
  await p.getByText('Spam or selling something').filter({ visible: true }).first().click();
  await p.waitForTimeout(400);
  // Start a group: go back to movie, pick a non-hot showtime
  await p.getByRole('button', { name: 'Back' }).click();
  await p.getByRole('button', { name: 'Showtimes' }).click();
  await p.getByRole('button', { name: /Start a group$/ }).nth(3).click();
  await p.getByText('No groups yet').filter({ visible: true }).first().waitFor();
  await shot('13-showtime-empty');
  await p.getByRole('button', { name: 'Start a group for this showtime' }).click();
  await p.getByText('Group size').filter({ visible: true }).first().waitFor();
  await p.getByRole('button', { name: 'Up to 4' }).click();
  await shot('14-create');
  await p.getByLabel('Note for the group').fill('Meet at concessions 15 min early');
  await p.getByRole('button', { name: 'Post public group' }).click();
  await p.getByText('Who’s going · 1 of 4').filter({ visible: true }).first().waitFor();
  await shot('15-created');
  for (let i = 0; i < 6; i++) {
    const back = p.getByRole('button', { name: /^(Back|Showtimes)$/ }).filter({ visible: true }).first();
    if (!(await back.count())) break;
    await back.click(); await p.waitForTimeout(400);
  }
  await shot('15b-home-after');
  await p.getByRole('tab', { name: /Profile/ }).or(p.getByRole('link', { name: /Profile/ })).or(p.getByRole('button', { name: /Profile/ })).first().click();
  await p.getByText('Your profile').filter({ visible: true }).first().waitFor();
  await shot('16-profile');
  await p.getByRole('tab', { name: /My Groups/ }).or(p.getByRole('link', { name: /My Groups/ })).or(p.getByRole('button', { name: /My Groups/ })).first().click();
  await p.getByText('My groups').filter({ visible: true }).first().waitFor();
  await shot('17-mygroups');
  console.log('ERRORS:', JSON.stringify(errs, null, 1));
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
