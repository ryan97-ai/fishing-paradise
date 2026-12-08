import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)).replace(/\/$/, '');
const port = Number(process.env.PORT || 4173);
const prefix = '/fishing-paradise/';
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ogg':'audio/ogg','.mp3':'audio/mpeg','.glb':'model/gltf-binary'};

createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {Allow:'GET, HEAD'}).end();
    return;
  }
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    if (path === '/') { res.writeHead(302, {Location:prefix}).end(); return; }
    const relative = path.startsWith(prefix) ? path.slice(prefix.length) || 'index.html' : '';
    const file = resolve(root, relative);
    const segments = relative.split('/');
    const allowed = relative === 'index.html' || /^(css|js|assets\/(?:game|fish|images))\//.test(relative);
    if (!allowed || segments.some(s => s.startsWith('.') || s.includes('\\')) || !file.startsWith(root + sep)) {
      res.writeHead(404).end(); return;
    }
    const body = await readFile(file);
    res.writeHead(200, {'Content-Type':types[extname(file)] || 'application/octet-stream', 'Cache-Control':'no-store'});
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    res.writeHead(err instanceof URIError ? 400 : err.code === 'ENOENT' || err.code === 'EISDIR' ? 404 : 500).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}${prefix}`));
