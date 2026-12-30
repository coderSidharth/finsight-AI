// Standalone offline browser smoke test. Requires a trusted Chromium executable
// and an existing Playwright runtime, with no running server or real account.
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

const [executablePath, dist = path.resolve(__dirname, '../dist')] = process.argv.slice(2);
const origin = 'http://finsight.invalid';

async function run() {
  assert.ok(executablePath && path.isAbsolute(executablePath), 'Pass the verified browser executable path');
  const browser = await chromium.launch({
    executablePath, headless: true,
    args: ['--disable-background-networking', '--disable-sync', '--no-first-run'],
  });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.setDefaultTimeout(5000);
    const requests = [];
    await page.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname.startsWith('/api/')) {
        if (request.method() !== 'POST') return route.abort();
        requests.push({ endpoint: url.pathname, fields: Object.keys(request.postDataJSON()).sort() });
        return route.fulfill({ status: 400, json: { error: 'Mock submission received' } });
      }
      const asset = /^\/assets\/[\w.-]+$/.test(url.pathname);
      if (!asset && !request.isNavigationRequest()) return route.abort();
      return route.fulfill({ path: path.join(dist, asset ? url.pathname.slice(1) : 'index.html') });
    });
    for (const form of ['login', 'register']) {
      for (const method of ['Enter', 'click']) {
        await page.goto(origin + '/' + form);
        const password = page.locator('input[type=password]');
        const registering = form === 'register';
        const count = requests.length;
        await password.press('Enter');
        await page.getByText(/Please fill in/).waitFor();
        assert.equal(requests.length, count);
        assert.equal(await page.locator('select').count(), 0);
        if (registering) await page.locator('input[type=text]').fill('Fictional Tester');
        await page.locator('input[type=email]').fill('fictional@example.invalid');
        await password.fill('mock-input');
        if (method === 'Enter') await password.press('Enter');
        else await page.locator('button[type=submit]').click();
        await page.getByText('Mock submission received').waitFor();
        assert.deepEqual(requests.slice(count), [{
          endpoint: '/api/auth/' + form,
          fields: registering ? ['email', 'name', 'password'] : ['email', 'password'],
        }]);
        console.log(form, method, 'passed');
      }
    }
  } finally {
    await browser.close();
  }
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
