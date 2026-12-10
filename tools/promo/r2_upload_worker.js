// Cloudflare MCP `execute` snippet: deploy the temporary upload Worker for R2 bucket littlejoy-media.
// 1) Replace TOKEN with a fresh random hex (python3 -c "import secrets;print(secrets.token_hex(16))"), never reuse an old one.
// 2) Run this with the Cloudflare MCP execute tool; Worker URL = https://media-upload-tmp.<workers subdomain>.workers.dev (sub.result.subdomain).
// 3) Upload on the Mac:  curl -s -X PUT -H 'x-token: TOKEN' --data-binary @<file.mp4> https://media-upload-tmp.<sub>.workers.dev/social/<lowercase_name>.mp4
// 4) Check every public URL: curl -sI https://media.littlejoy.dev/social/<name>.mp4  -> 200
// 5) ALWAYS delete afterwards:  async () => (await cloudflare.request({ method: "DELETE", path: `/accounts/${accountId}/workers/scripts/media-upload-tmp` })).success
async () => {
  const sub = await cloudflare.request({ method: "GET", path: `/accounts/${accountId}/workers/subdomain` });
  const code = `export default { async fetch(req, env) {
    if (req.method !== 'PUT' || req.headers.get('x-token') !== 'TOKEN') return new Response('no', { status: 403 });
    const key = new URL(req.url).pathname.slice(1);
    if (!/^social\\/[a-z0-9_\\-]+\\.mp4$/.test(key)) return new Response('bad key', { status: 400 });
    await env.B.put(key, req.body, { httpMetadata: { contentType: 'video/mp4' } });
    return new Response('ok ' + key);
  } };`;
  const metadata = { main_module: "worker.js", compatibility_date: "2026-11-01", bindings: [{ type: "r2_bucket", name: "B", bucket_name: "littlejoy-media" }] };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append("worker.js", new Blob([code], { type: "application/javascript+module" }), "worker.js");
  const up = await cloudflare.request({ method: "PUT", path: `/accounts/${accountId}/workers/scripts/media-upload-tmp`, body: form });
  const en = await cloudflare.request({ method: "POST", path: `/accounts/${accountId}/workers/scripts/media-upload-tmp/subdomain`, body: { enabled: true } });
  return { sub: sub.result, up: up.success, en: en.success };
}
