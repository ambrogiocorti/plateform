// Accesso (associazione, PIN), barra laterale, dashboard admin, dispositivi, galleria.
// Uso: HUB_URL=http://localhost:8090 SHOTS=/tmp/shots node tools/e2e/access-shell.cjs
const { chromium, devices } = require('playwright');
const HUB = process.env.HUB_URL || 'http://localhost:8090';
const SHOTS = process.env.SHOTS || '/tmp';
(async () => {
  const b = await chromium.launch();
  const errors = [];
  const desk = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  desk.on('pageerror', (e) => errors.push(e.message));
  desk.on('console', (m) => m.type() === 'error' && !/401|403|429/.test(m.text()) && errors.push(m.text()));

  await desk.goto(HUB + '/');
  await desk.getByRole('heading', { name: 'Associa questo dispositivo' }).waitFor();
  await desk.screenshot({ path: SHOTS + '/accesso-associa.png' });
  await desk.getByRole('button', { name: 'Associa senza codice (solo prova)' }).click();
  await desk.getByRole('heading', { name: 'Chi sta lavorando?' }).waitFor();
  await desk.getByRole('button', { name: /^Ambrogio/ }).click();

  // Admin: pagina iniziale = Oggi, con barra laterale.
  await desk.getByRole('heading', { name: 'Oggi', exact: true }).waitFor();
  await desk.getByRole('navigation', { name: 'Aree' }).waitFor();
  await desk.screenshot({ path: SHOTS + '/admin-oggi.png' });

  // Profilo: imposta il PIN due volte.
  await desk.getByRole('link', { name: 'Il mio profilo' }).click();
  for (const round of [1, 2]) {
    for (const d of '4827') await desk.getByRole('button', { name: d, exact: true }).click();
    await desk.getByRole('button', { name: 'Entra' }).click();
  }
  await desk.getByText('PIN salvato').waitFor();

  // Dispositivi: genera un codice.
  await desk.getByRole('link', { name: 'Gestione' }).click();
  await desk.getByRole('button', { name: /Dispositivi/ }).click();
  await desk.getByRole('button', { name: 'Genera codice' }).click();
  await desk.getByText(/Valido ancora/).waitFor();
  await desk.screenshot({ path: SHOTS + '/admin-dispositivi.png' });

  // Cassa con barra laterale.
  await desk.getByRole('link', { name: 'Cassa' }).click();
  await desk.getByRole('heading', { name: 'Cassa', exact: true }).waitFor();
  await desk.screenshot({ path: SHOTS + '/cassa-laterale.png' });

  // Cambio operatore e rientro con PIN (errore, poi giusto).
  await desk.getByRole('button', { name: 'Cambia operatore' }).click();
  await desk.getByRole('heading', { name: 'Chi sta lavorando?' }).waitFor();
  await desk.screenshot({ path: SHOTS + '/accesso-operatori.png' });
  await desk.getByRole('button', { name: /Ambrogio/ }).first().click();
  for (const d of '1111') await desk.getByRole('button', { name: d, exact: true }).click();
  await desk.getByRole('button', { name: 'Entra' }).click();
  await desk.getByText('PIN errato.').waitFor();
  await desk.screenshot({ path: SHOTS + '/accesso-pin.png' });
  for (const d of '4827') await desk.getByRole('button', { name: d, exact: true }).click();
  await desk.getByRole('button', { name: 'Entra' }).click();
  await desk.getByRole('heading', { name: 'Oggi', exact: true }).waitFor();
  console.log('PIN login ok');

  // Telefono del cameriere: nessuna barra laterale, intestazione blu notte.
  const phone = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  phone.on('pageerror', (e) => errors.push(e.message));
  await phone.goto(HUB + '/');
  await phone.getByRole('button', { name: 'Associa senza codice (solo prova)' }).click();
  await phone.getByRole('button', { name: 'Giulia (cameriera)' }).click();
  await phone.getByRole('heading', { name: 'Tavoli', exact: true }).waitFor();
  const sidebarVisible = await phone.getByRole('navigation', { name: 'Aree' }).isVisible();
  if (sidebarVisible) throw new Error('barra laterale visibile sul telefono');
  await phone.screenshot({ path: SHOTS + '/telefono-tavoli.png' });

  const gallery = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await gallery.goto(HUB + '/design');
  await gallery.screenshot({ path: SHOTS + '/design-system.png', fullPage: true });

  console.log('errors', JSON.stringify(errors));
  await b.close();
  if (errors.length) process.exit(1);
})().catch((e) => {
  console.error('FAIL', e.message);
  process.exit(1);
});
