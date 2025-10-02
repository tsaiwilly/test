import http from 'node:http';
import { spawn } from 'node:child_process';

function request(url) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
  });
}

const child = spawn('node', ['server/index.js'], { stdio: ['ignore', 'pipe', 'pipe'] });
let serverUrl = null;

child.stdout.on('data', (buf) => {
  const text = buf.toString();
  const match = text.match(/Server running on (http:\/\/localhost:\d+)/);
  if (match) {
    serverUrl = match[1];
    (async () => {
      try {
        const res = await request(serverUrl + '/');
        console.log('Homepage status:', res.status);
        console.log('Has editor apply:', res.body.includes('/__editor/apply.js'));
        console.log('Has editor ui:', res.body.includes('/__editor/editor.js'));
      } catch (e) {
        console.error('Request failed:', e.message);
      } finally {
        child.kill('SIGTERM');
      }
    })();
  }
  process.stdout.write(text);
});

child.stderr.on('data', (buf) => process.stderr.write(buf));

child.on('exit', (code) => {
  process.exit(code || 0);
});
