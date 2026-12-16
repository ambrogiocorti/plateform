// Cash desk e2e: open day, counter sale with pickup number, table bill paid
// alla romana in 2 + by dishes, evening close. Run against a fresh hub.
const { chromium, devices } = require('playwright');
const HUB = process.env.HUB_URL || 'http://localhost:8090';
const SHOTS = process.env.SHOTS || '/tmp';
(async () => {
  const b = await chromium.launch();
  const errors = [];
  const phone = await (await b.newContext({ ...devices['Pixel 7'] })).newPage();
  const desk = await (await b.newContext({ viewport: { width: 1280, height: 820 } })).newPage();
  for (const p of [phone, desk]) { p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text())); }

  await desk.goto(HUB + '/');
  await desk.getByRole('button', { name: 'Associa senza codice (solo prova)' }).click();
  await desk.getByRole('button', { name: 'Cassa 1' }).click();
  await desk.getByLabel('Fondo iniziale').fill('100');
  await desk.getByRole('button', { name: /Apri cassa con/ }).click();

  // Counter sale: 2 salamelle + coca, cash 20 €
  await desk.getByRole('button', { name: /^Salamella alla griglia/ }).click();
  await desk.getByRole('button', { name: /^Salamella alla griglia/ }).click();
  await desk.getByRole('button', { name: /^Coca-Cola lattina/ }).click();
  await desk.getByRole('button', { name: '20,00 €' }).click();
  await desk.getByText('2,50 €').first().waitFor();
  await desk.screenshot({ path: SHOTS + '/cassa-banco.png' });
  await desk.getByRole('button', { name: 'Incassa e invia' }).click();
  await desk.getByText('Numero di ritiro').waitFor();
  await desk.screenshot({ path: SHOTS + '/cassa-ritiro.png' });
  await desk.getByRole('button', { name: 'Chiudi numero di ritiro' }).click();

  // Waiter: table 2, 2 lasagne + 2 water
  await phone.goto(HUB + '/');
  await phone.getByRole('button', { name: 'Associa senza codice (solo prova)' }).click();
  await phone.getByRole('button', { name: 'Giulia (cameriera)' }).click();
  await phone.getByRole('button', { name: /Tavolo 2\b/ }).first().click();
  await phone.getByRole('button', { name: 'Apri conto e ordina' }).click();
  await phone.getByRole('button', { name: 'Aggiungi Lasagne alla bolognese' }).click();
  await phone.getByRole('button', { name: 'Aggiungi Lasagne alla bolognese' }).click();
  await phone.getByRole('button', { name: 'Aggiungi Acqua naturale 0,5 l' }).click();
  await phone.getByRole('button', { name: 'Aggiungi Acqua naturale 0,5 l' }).click();
  await phone.getByRole('button', { name: /Invia in cucina/ }).click();
  await phone.getByText('4 piatti inviati').waitFor();

  // Cash desk: pay first lasagna by dish (card), then rest alla romana in 2 (cash)
  await desk.getByRole('button', { name: 'Conti da incassare' }).click();
  await desk.getByRole('button', { name: /Tavolo 2/ }).click();
  await desk.getByRole('button', { name: 'Per piatti' }).click();
  await desk.getByRole('button', { name: /Aggiungi uno: Lasagne/ }).click();
  await desk.getByRole('radio', { name: 'POS' }).click();
  await desk.screenshot({ path: SHOTS + '/cassa-conto.png' });
  await desk.getByRole('button', { name: 'Incassa', exact: true }).click();
  await desk.getByText('Pagati 1 di 2').waitFor();
  await desk.getByRole('button', { name: 'Alla romana' }).click();
  await desk.getByRole('radio', { name: 'Contanti' }).click();
  for (let i = 0; i < 2; i++) {
    await desk.getByRole('button', { name: 'Importo esatto' }).click();
    await desk.getByRole('button', { name: 'Incassa', exact: true }).click();
    await desk.waitForTimeout(300);
  }
  await desk.getByRole('button', { name: 'Chiudi conto e libera' }).click();

  // Evening close: expected 100 + 20 (counter, change given) ... count
  await desk.getByRole('button', { name: 'Chiusura serata' }).click();
  await desk.getByText('Contante atteso nel cassetto').waitFor();
  const expected = await desk.locator('text=Contante atteso nel cassetto').locator('xpath=..').innerText();
  console.log('expected row:', expected.replace(/\n/g, ' '));
  await desk.screenshot({ path: SHOTS + '/cassa-chiusura.png' });
  const value = expected.match(/([\d.]+,\d\d)/)[1];
  await desk.getByLabel('Contante contato').fill(value);
  await desk.getByRole('button', { name: 'Chiudi la serata' }).click();
  await desk.getByText('Serata chiusa').waitFor();
  console.log((await desk.locator('section').last().innerText()).replace(/\n/g, ' | '));
  console.log('errors', errors);
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
