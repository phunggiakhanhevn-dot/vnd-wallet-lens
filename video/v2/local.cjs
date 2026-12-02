// Serve local web/ files in place of the live surge site (same origin, so the worker's CORS allows it)
const fs = require('fs'), path = require('path');
const WEB = path.resolve(__dirname, '../../web');
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.gif': 'image/gif' };
module.exports = async function useLocal(ctx) {
  if (!process.env.LOCAL) return;
  await ctx.route(/^https:\/\/vnd-wallet-lens\.surge\.sh\//, (route) => {
    const u = new URL(route.request().url()); let p = u.pathname === '/' ? '/index.html' : u.pathname;
    const f = path.join(WEB, p);
    if (!f.startsWith(WEB) || !fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
    route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } });
  });
};
