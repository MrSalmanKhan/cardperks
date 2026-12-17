// Runs the review-sheet tests in Chromium against the app in this repository, with Firebase replaced by an in-memory fake
// (mocks.js). Serves the repository root on a free port. Usage: npm install && npx playwright install chromium && npm test
const http = require('http'), fs = require('fs'), path = require('path'), {spawn} = require('child_process');
const root = path.join(__dirname, '..', '..'), types = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json'};
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(root, u.endsWith('/') ? u + 'index.html' : u);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end() }
  r.writeHead(200, {'content-type': types[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(r);
});
server.listen(0, async () => {   /* tests run as child processes, asynchronously: the server in this process must keep answering the browser */
  const url = `http://localhost:${server.address().port}/`;
  let failed = 0;
  for (const t of fs.readdirSync(__dirname).filter(x => x.endsWith('.test.js')).sort()) {
    console.log(`\n=== ${t}`);
    const code = await new Promise(res => spawn('node', [path.join(__dirname, t)], {stdio: 'inherit', env: {...process.env, APP_URL: url}, cwd: __dirname}).on('exit', res));
    if (code !== 0) failed++;
  }
  server.close(); console.log(failed ? `\n${failed} test file(s) failed` : '\nAll review tests passed'); process.exit(failed ? 1 : 0);
});
