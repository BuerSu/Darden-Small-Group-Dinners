/* Uses only Node built-ins. Never prints provider responses, credentials or URLs. */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function deploy(env = process.env, request = fetch, pause = sleep) {
  const { RENDER_API_KEY: key, RENDER_SERVICE_ID: service, APP_URL: appUrl, GITHUB_SHA: sha } = env;
  if (!key || !/^srv-[a-z0-9]+$/.test(service || '') || !/^[a-f0-9]{40}$/.test(sha || '')) {
    throw new Error('Configure RENDER_API_KEY, RENDER_SERVICE_ID and GITHUB_SHA.');
  }
  const website = new URL(appUrl);
  if (website.protocol !== 'https:' || website.username || website.password || website.search || website.hash || website.pathname !== '/') {
    throw new Error('APP_URL must be the HTTPS origin of the Render web service.');
  }
  const base = `https://api.render.com/v1/services/${service}/deploys`;
  async function api(url, options = {}) {
    const response = await request(url, {
      ...options,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error(`Render API request failed (HTTP ${response.status}).`);
    return response.json();
  }
  const deployment = await api(base, { method: 'POST', body: JSON.stringify({ commitId: sha }) });
  if (!/^dep-[a-z0-9]+$/.test(deployment.id || '')) throw new Error('Render did not return a deployment ID.');
  const failures = new Set(['build_failed', 'update_failed', 'pre_deploy_failed', 'canceled', 'deactivated']);
  for (let attempt = 0; attempt < 120; attempt++) {
    const current = await api(`${base}/${deployment.id}`);
    if (failures.has(current.status)) throw new Error('Render deployment failed. Check the Render dashboard.');
    if (current.status === 'live') {
      if (current.commit?.id !== sha) throw new Error('Render deployed a different commit from the one tested.');
      const page = await request(new URL('/Guests/Browsing-dinner-events.html', website), { signal: AbortSignal.timeout(30000) });
      if (!page.ok || !(page.headers.get('content-type') || '').includes('text/html')) {
        throw new Error('Deployment is live but the website smoke check failed.');
      }
      console.log('The tested commit is live; website smoke check passed.');
      return;
    }
    await pause(10000);
  }
  throw new Error('Render deployment timed out. Check the Render dashboard before retrying.');
}

if (require.main === module) {
  deploy().catch(error => {
    // Network exception messages can include request details. Keep CI output generic.
    const safe = /^(Configure |APP_URL |Render |Deployment )/.test(error.message);
    console.error(safe ? error.message : 'Deployment request failed. Check configuration and the Render dashboard.');
    process.exitCode = 1;
  });
}
module.exports = { deploy };
