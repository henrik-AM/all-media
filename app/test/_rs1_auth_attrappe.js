// RS1 prüft die Zustimmung vor Auth; dieser Weg darf nie ein Konto anlegen.
async function rs1AuthAttrappe(page) {
  const aufrufe = [];
  await page.route('**/auth/v1/signup**', async (route) => {
    aufrufe.push(route.request().postDataJSON());
    await route.fulfill({ status: 400, contentType: 'application/json',
      body: JSON.stringify({ message: 'RS1_AUTH_ATTRAPPE' }) });
  });
  return aufrufe;
}
module.exports = { rs1AuthAttrappe };
