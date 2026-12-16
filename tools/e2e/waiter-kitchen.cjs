const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const errors = [];
  const phone = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const tablet = await (await b.newContext({ viewport: { width: 1180, height: 820 } })).newPage();
  for (const p of [phone, tablet]) { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type()==='error' && errors.push(m.text())); }
  await phone.goto('' + (process.env.HUB_URL || 'http://localhost:8090') + '/');
  await phone.getByRole('button', { name: 'Associa senza codice (solo prova)' }).click();
  await phone.getByRole('button', { name: 'Giulia (cameriera)' }).click();
  await phone.getByRole('button', { name: /Tavolo 1\b/ }).first().click();
  await phone.getByRole('button', { name: 'Apri conto e ordina' }).click();
  await phone.getByLabel('Cerca piatto').waitFor();
  const t0 = Date.now();
  await phone.getByRole('button', { name: 'Aggiungi Tagliere di salumi e formaggi' }).click();
  await phone.getByLabel('Cerca piatto').fill('lasa');
  await phone.getByRole('button', { name: 'Aggiungi Lasagne alla bolognese' }).click();
  await phone.getByRole('button', { name: 'Aggiungi Lasagne alla bolognese' }).click();
  await phone.getByLabel('Cerca piatto').fill('');
  await phone.getByRole('button', { name: 'Aggiungi Pasta al pomodoro (bambini)' }).click();
  await phone.getByRole('button', { name: 'Penne' }).click();
  await phone.getByRole('button', { name: /^Aggiungi ·/ }).click();
  await phone.getByRole('button', { name: 'Aggiungi Acqua naturale 0,5 l' }).click();
  await phone.getByRole('button', { name: 'Aggiungi Coca-Cola lattina' }).click();
  await phone.getByRole('button', { name: /Invia in cucina/ }).click();
  await phone.getByText('6 piatti inviati').waitFor();
  console.log('ORD-01 interaction ms', Date.now() - t0);
  await phone.screenshot({ path: '' + (process.env.SHOTS || '/tmp') + '/e2e-phone-sent.png' });

  await tablet.goto('' + (process.env.HUB_URL || 'http://localhost:8090') + '/');
  await tablet.getByRole('button', { name: 'Associa senza codice (solo prova)' }).click();
  await tablet.getByRole('button', { name: 'Cucina' }).click();
  await tablet.getByText('Tavolo 1').first().waitFor();
  await tablet.screenshot({ path: '' + (process.env.SHOTS || '/tmp') + '/e2e-kitchen-1.png' });
  await tablet.getByRole('button', { name: /Tagliere/ }).click();
  await tablet.getByText('In preparazione').first().waitFor();
  // Waiter fires course 2 from the phone; kitchen sees it live.
  await phone.getByRole('button', { name: /Fai partire uscita 2/ }).click();
  await tablet.getByRole('button', { name: '2× Lasagne alla bolognese' }).waitFor({ timeout: 5000 });
  await tablet.screenshot({ path: '' + (process.env.SHOTS || '/tmp') + '/e2e-kitchen-mid.png' }); await tablet.getByRole('button', { name: 'Tutto pronto' }).first().click();
  await tablet.waitForTimeout(500);
  await tablet.screenshot({ path: '' + (process.env.SHOTS || '/tmp') + '/e2e-kitchen-2.png' });
  await phone.screenshot({ path: '' + (process.env.SHOTS || '/tmp') + '/e2e-phone-after.png' });
  // Reload keeps everything (snapshot from hub)
  await phone.reload();
  await phone.getByText(/piatti inviati/).waitFor();
  console.log('errors', errors);
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
