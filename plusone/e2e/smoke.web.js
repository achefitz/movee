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
  // The demo seeds groups for "tonight", so pin the page's clock to noon New York time:
  // the run then looks the same whenever it happens.
  const nyDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const nyOffset = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'longOffset' })
    .formatToParts(new Date()).find((x) => x.type === 'timeZoneName').value.replace('GMT', '') || 'Z';
  await p.clock.setFixedTime(new Date(`${nyDay}T12:00:00${nyOffset}`));
  await p.goto(`${process.env.BASE_URL || 'http://localhost:8099'}/`);
  await p.getByText('Who’s going tonight?').filter({ visible: true }).first().waitFor();
  await shot('1-home');
  // Enter a ZIP: the 10 nearest AMCs, as a list. Pick one: only films playing there are listed.
  await p.getByRole('button', { name: /^Theater: / }).click(); // collapsed until tapped
  await p.getByLabel('ZIP code').fill('10023');
  await p.getByRole('button', { name: 'Find theaters' }).click();
  await p.getByText('Near 10023').filter({ visible: true }).first().waitFor();
  // Every chain by default; pick Regal and only Regals are listed, add AMC for both, back to All.
  await p.getByRole('button', { name: /^Regal Times Square,/ }).waitFor();
  await p.getByRole('button', { name: 'Regal theaters', exact: true }).click();
  await p.getByRole('button', { name: /^Theater: Regal theaters near 10023/ }).waitFor();
  await p.getByRole('button', { name: /^AMC Lincoln Square 13,/ }).waitFor({ state: 'detached', timeout: 5000 }).catch(() => { throw new Error('Regal only should hide AMCs'); });
  await p.getByRole('button', { name: /^Regal Union Square,/ }).waitFor();
  await shot('1a1-regal');
  await p.getByRole('button', { name: 'AMC theaters', exact: true }).click();
  await p.getByRole('button', { name: /^AMC Lincoln Square 13,/ }).waitFor();
  await p.getByRole('button', { name: /^Alamo Drafthouse/ }).waitFor({ state: 'detached', timeout: 5000 }).catch(() => { throw new Error('AMC + Regal should hide Alamo'); });
  await p.getByRole('button', { name: 'All theaters', exact: true }).click();
  await p.getByRole('button', { name: /^Theater: All theaters near 10023/ }).waitFor();
  await shot('1a-nearby');
  // Star a theater: it's saved on the device and listed first.
  await p.getByRole('button', { name: 'Star AMC 84th Street 6' }).click();
  await p.getByRole('button', { name: 'Unstar AMC 84th Street 6' }).waitFor();
  await shot('1a2-starred');
  await p.getByRole('button', { name: /^AMC Lincoln Square 13,/ }).click();
  await p.getByText('Playing here').filter({ visible: true }).first().waitFor();
  await shot('1b-theater');
  // The list stays put (scroll inside it); back to all of them.
  await p.getByRole('button', { name: /^Theater: AMC Lincoln Square 13/ }).click();
  await p.getByRole('button', { name: /^All \d+ nearby,/ }).click();
  await p.getByText('Now playing nearby').filter({ visible: true }).first().waitFor();
  // Search films: no match, then part of a real title (case and accents don't matter).
  await p.getByLabel('Search movies').fill('zzqx');
  await p.getByText('No matches').filter({ visible: true }).first().waitFor();
  const firstTitle = (await p.getByRole('button', { name: / going$/ }).first().getAttribute('aria-label')).split(',')[0];
  await p.getByLabel('Search movies').fill(firstTitle.split(' ')[0].toUpperCase());
  await p.getByRole('button', { name: firstTitle, exact: true }).filter({ visible: true }).first().waitFor();
  await shot('1c-search');
  await p.getByRole('button', { name: 'Clear search' }).click();
  await p.getByText('Now playing nearby').filter({ visible: true }).first().waitFor();
  // Open the film of the first group forming tonight (titles change weekly with TMDB data).
  const card = await p.getByRole('button', { name: / going$/ }).first().getAttribute('aria-label');
  const title = card.split(',')[0];
  await p.getByRole('button', { name: title, exact: true }).first().click();
  await p.getByText('Going today').filter({ visible: true }).first().waitFor();
  await shot('2-movie');
  // The tab bar stays on the movie page; scrolling locks the film's bar at the top.
  if (!(await p.getByRole('tab', { name: /Movies/ }).filter({ visible: true }).count())) throw new Error('tab bar should stay on the movie page');
  await p.mouse.move(200, 500); await p.mouse.wheel(0, 900); await p.waitForTimeout(400);
  await shot('2b-movie-scrolled');
  await p.mouse.wheel(0, -2000); await p.waitForTimeout(300);
  // Premium formats get their own section, before Standard.
  await p.getByText('Standard', { exact: true }).filter({ visible: true }).first().waitFor();
  // A group going today, listed by time and theater.
  await p.getByRole('button', { name: /’s group/ }).filter({ visible: true }).first().click();
  await p.getByText('Who’s going ·', { exact: false }).filter({ visible: true }).first().waitFor();
  await shot('4-group-before');
  await p.getByRole('button', { name: 'Join group' }).click();
  // Sign-up starts with Google or email. Look at the email form (live username check), then use Google.
  await p.getByText('Join PlusOne').filter({ visible: true }).first().waitFor();
  await shot('5-signup-start');
  await p.getByRole('button', { name: 'Continue with email' }).click();
  await p.getByLabel('First name').fill('Alex');
  await p.getByLabel('Username').fill('mayar'); // taken in the demo
  await p.getByText('Taken. Try another.').filter({ visible: true }).first().waitFor();
  await p.getByLabel('Email').fill('alex@example.com');
  await shot('5b-signup-email');
  await p.getByRole('button', { name: /continue with Google/i }).filter({ visible: true }).first().click();
  await p.getByRole('button', { name: 'Continue with Google' }).click();
  // Back from Google: name filled in from the Google account, just pick a username.
  await p.getByText('Pick a username').filter({ visible: true }).first().waitFor();
  if ((await p.getByLabel('Last name').inputValue()) !== 'Chen') throw new Error('Google name was not prefilled');
  await p.getByLabel('Username').fill('Alex.Chen');
  await p.getByText('@alex.chen is yours').filter({ visible: true }).first().waitFor();
  await shot('6-signup-username');
  await p.getByRole('button', { name: 'Done' }).click();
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
  // Start a group: back to the film, pick a day nobody's going, pick theater and time.
  await p.getByRole('button', { name: 'Back' }).filter({ visible: true }).first().click();
  await p.getByRole('button', { name: /^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d+$/ }).filter({ visible: true }).last().click();
  await p.getByText('Nobody’s going', { exact: false }).filter({ visible: true }).first().waitFor();
  await shot('13-movie-empty-day');
  // Tap one of that day's showtimes: a sheet offers groups at that time, start one, or buy on AMC.
  await p.getByRole('button', { name: /^\d{1,2}:\d{2}(am|pm)/ }).filter({ visible: true }).nth(1).click();
  await p.getByText('Buy tickets on AMC').filter({ visible: true }).first().waitFor();
  await shot('13b-time-sheet');
  await p.getByRole('button', { name: /^Start a group at / }).filter({ visible: true }).first().click();
  await p.getByText('Group size').filter({ visible: true }).first().waitFor();
  // Theater and time come filled in from the showtime that was tapped: a summary, not the form.
  await p.getByRole('button', { name: 'Change showtime' }).waitFor();
  if (await p.getByLabel('Showtime', { exact: true }).count()) throw new Error('the showtime form should be collapsed');
  // Group size slider: drag to the end, then tap a number.
  const slider = p.getByRole('slider', { name: 'Group size' }).or(p.getByLabel('Group size', { exact: true })).first();
  const box = await slider.boundingBox();
  await p.mouse.move(box.x + box.width * 0.45, box.y + box.height / 2);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 5 });
  await p.mouse.move(box.x + box.width + 30, box.y + box.height / 2, { steps: 5 });
  await p.mouse.up();
  await p.getByText('Group size · up to 8 people').filter({ visible: true }).first().waitFor();
  await p.getByRole('button', { name: '4 people', exact: true }).click();
  await p.getByText('Group size · up to 4 people').filter({ visible: true }).first().waitFor();
  await shot('14-create');
  await p.getByLabel('Note for the group').fill('Meet at concessions 15 min early');
  await p.getByRole('button', { name: 'Public · anyone' }).click();
  await p.getByRole('button', { name: 'Post public group' }).click();
  await p.getByText('Who’s going · 1 of 4').filter({ visible: true }).first().waitFor();
  // The note shows on the group page (not posted into the encrypted chat).
  await p.getByText('Meet at concessions 15 min early').filter({ visible: true }).first().waitFor();
  await p.getByText('End-to-end encrypted', { exact: false }).filter({ visible: true }).first().waitFor();
  await shot('15-created');
  for (let i = 0; i < 6; i++) {
    const back = p.getByRole('button', { name: /^(Back|Showtimes)$/ }).filter({ visible: true }).first();
    if (!(await back.count())) break;
    await back.click(); await p.waitForTimeout(400);
  }
  await shot('15b-home-after');
  await p.getByRole('tab', { name: /Profile/ }).or(p.getByRole('link', { name: /Profile/ })).or(p.getByRole('button', { name: /Profile/ })).first().click();
  await p.getByText('Your profile').filter({ visible: true }).first().waitFor();
  await p.getByText('@alex.chen', { exact: false }).filter({ visible: true }).first().waitFor();
  await p.getByText('Movies seen · 2').filter({ visible: true }).first().waitFor();
  if (await p.getByText(/^(Dec|Nov|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct) \d+$/).filter({ visible: true }).count()) throw new Error('movies seen should start collapsed');
  await p.getByRole('button', { name: 'Movies seen, 2' }).click();
  await p.getByText(/^(Dec|Nov|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct) \d+$/).filter({ visible: true }).first().waitFor();
  await shot('16-profile');
  await p.getByRole('tab', { name: /My Groups/ }).or(p.getByRole('link', { name: /My Groups/ })).or(p.getByRole('button', { name: /My Groups/ })).first().click();
  await p.getByText('My groups').filter({ visible: true }).first().waitFor();
  // Maya's invite shows on the Groups tab now, not Friends.
  await p.getByText('Invites · 1').filter({ visible: true }).first().waitFor();
  await shot('17-mygroups');
  const tab = (n) => p.getByRole('tab', { name: n }).or(p.getByRole('link', { name: n })).or(p.getByRole('button', { name: n })).first();
  // Friends: accept a request, join a friend's plan in one tap, add someone with their link.
  await tab(/Friends/).click();
  await p.getByText('Friend requests', { exact: false }).filter({ visible: true }).first().waitFor();
  await shot('18-friends');
  await p.getByRole('button', { name: 'Accept' }).filter({ visible: true }).first().click();
  await p.getByText('are friends', { exact: false }).filter({ visible: true }).first().waitFor();
  // (The Groups tab, mounted behind this one, has a Join on the same invite: click the one under "Your friends".)
  await p.getByText(/^Your friends/).locator('..').getByRole('button', { name: 'Join', exact: true }).first().click();
  await p.getByText('You’re in with', { exact: false }).filter({ visible: true }).first().waitFor();
  await shot('19-friends-joined');
  await p.getByRole('button', { name: 'Add friends', exact: true }).filter({ visible: true }).first().click();
  await p.getByLabel('Your friend link').filter({ visible: true }).first().waitFor();
  // Add someone by username.
  await p.getByLabel('Friend’s username').fill('@OmarF');
  await p.getByText('Omar F.').filter({ visible: true }).first().waitFor();
  await shot('20-add-friends');
  await p.getByRole('button', { name: 'Add', exact: true }).click();
  await p.getByText('Request sent to Omar').filter({ visible: true }).first().waitFor();
  await p.getByRole('button', { name: 'Open Lena’s link' }).click();
  await p.getByText('wants to see movies with you', { exact: false }).filter({ visible: true }).first().waitFor();
  await shot('21-friend-link');
  await p.getByRole('button', { name: 'Add Lena as a friend' }).click();
  await p.getByText('You and Lena are friends').filter({ visible: true }).first().waitFor();
  await p.getByText('Lena T.').filter({ visible: true }).first().waitFor();
  await shot('21b-friend-added');
  // Chats: one-on-one with friends (group chats stay on group pages). Maya's message is unread.
  await tab(/Chats/).click();
  await p.getByRole('button', { name: /^Maya R\., unread: / }).filter({ visible: true }).first().waitFor();
  if (await p.getByText(/^Messages with your friends/).locator('..').getByText('Project Hail Mary').count()) throw new Error('group chats should not be on the Chats tab');
  await shot('21c-chats');
  // Search chats: by name, and friends you haven't messaged yet.
  await p.getByLabel('Search chats').fill('dev');
  await p.getByRole('button', { name: /^Dev P\.: / }).filter({ visible: true }).first().waitFor();
  if (await p.getByRole('button', { name: /^Maya R\./ }).filter({ visible: true }).count()) throw new Error('search should hide Maya');
  await p.getByLabel('Search chats').fill('@lena');
  await p.getByText('Start a chat').filter({ visible: true }).first().waitFor();
  await shot('21c2-chat-search');
  await p.getByRole('button', { name: 'Clear search' }).click();
  await p.getByRole('button', { name: /^Maya R\., unread: / }).click();
  await p.getByLabel('Message Maya').fill('Saturday 9pm?');
  await p.getByRole('button', { name: 'Send' }).filter({ visible: true }).first().click();
  await p.getByText('Send me a time', { exact: false }).filter({ visible: true }).first().waitFor({ timeout: 5000 });
  await shot('21d-dm');
  await p.getByRole('button', { name: 'Back' }).filter({ visible: true }).first().click();
  await p.getByRole('button', { name: /^Maya R\.: / }).filter({ visible: true }).first().waitFor();
  // New message to a friend added a moment ago.
  await p.getByRole('button', { name: 'New message' }).click();
  await p.getByRole('button', { name: 'Message Lena T.' }).click();
  await p.getByText('Say hi to Lena.').filter({ visible: true }).first().waitFor();
  await p.getByRole('button', { name: 'Back' }).filter({ visible: true }).first().click();
  // Invite a friend into my group, then make it private.
  await tab(/My Groups/).click();
  await p.getByRole('button', { name: / 1 of 4 going$/ }).filter({ visible: true }).first().click();
  await p.getByRole('button', { name: 'Invite friends' }).filter({ visible: true }).first().click();
  await p.getByRole('button', { name: 'Invite Dev P.' }).click();
  await p.getByText('Invited Dev', { exact: false }).filter({ visible: true }).first().waitFor();
  await p.waitForTimeout(400);
  await shot('22-invite-sheet');
  await p.mouse.click(195, 60); // tap outside the sheet to close it
  await p.waitForTimeout(2800);
  await p.getByRole('button', { name: 'Make private' }).filter({ visible: true }).first().click();
  await p.getByText('Group is private', { exact: false }).filter({ visible: true }).first().waitFor();
  await p.screenshot({ path: `${S}/shots/23-group-private.png`, fullPage: true });
  console.log('shot 23-group-private');
  console.log('ERRORS:', JSON.stringify(errs, null, 1));
  await b.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
