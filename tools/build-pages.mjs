import fs from 'node:fs/promises';
import path from 'node:path';

// Build the existing interface for a GitHub Pages project URL.
// The shared database and document generation remain server-side.
const source = path.resolve(process.argv[2] || 'source');
const output = path.resolve(process.argv[3] || 'docs');
const backend = process.env.ATTENDANCE_API_ORIGIN;
if (!backend || new URL(backend).protocol !== 'https:') {
  throw new Error('Set ATTENDANCE_API_ORIGIN to the HTTPS backend origin.');
}
const template = (await fs.readFile(path.join(source, 'app/templates.ts'), 'utf8'))
  .replace('(title:string,script:string)', '(title,script)');
const { rootHTML, checkinHTML } = await import('data:text/javascript;base64,' + Buffer.from(template).toString('base64'));
await fs.mkdir(output, { recursive: true });
const boot = `<script>window.ATTENDANCE_API_ORIGIN=${JSON.stringify(new URL(backend).origin)};</script><script src="./connection.js" defer></script>`;
function html(value) {
  return value.replace('<head>','<head><meta name="referrer" content="no-referrer">').replace(/(href|src)="\/(attendance.css|organizer.js|checkin.js|notice-parser.js|auth-ui.js|assets\/[^"\s]+)"/g, '$1="./$2"')
    .replace('</head>', boot + '</head>')
    .replace(/<a href="\/signout-with-chatgpt[^<]*<\/a>/, '')
    .replace('Keep the organizer workspace and its exports private.', 'Share the check-in link with participants.');
}
// connection.js must execute before either application script.
function reorder(value) {
  return value.replace(/<script src="\.\/(organizer|checkin)\.js" defer><\/script>/, (script) => boot + script)
    .replace(boot + '</head>', '</head>');
}
const version=value=>value.replace(/(href|src)="\.\/(attendance.css|organizer.js|checkin.js|notice-parser.js|auth-ui.js)"/g,'$1="./$2?v=soft-approval-1"');
await fs.writeFile(path.join(output, 'index.html'), version(reorder(html(rootHTML))));
await fs.writeFile(path.join(output, 'checkin.html'), version(reorder(html(checkinHTML))));
for (const name of ['attendance.css', 'organizer.js', 'checkin.js', 'notice-parser.js', 'auth-ui.js']) {
  let value = await fs.readFile(path.join(source, 'public', name), 'utf8');
  if (name === 'organizer.js') {
    value = value.replace("const base=id=>'/api/admin/meetings/'+id", "const base=id=>window.ATTENDANCE_API_ORIGIN+'/api/admin/meetings/'+id");
  }
  if (name === 'checkin.js') {
    value = value.replace("token=location.pathname.split('/').filter(Boolean).pop()", "token=new URLSearchParams(location.search).get('meeting')||''");
  }
  await fs.writeFile(path.join(output, name), value);
}
await fs.cp(path.join(source,'public/assets'),path.join(output,'assets'),{recursive:true});
await fs.writeFile(path.join(output, 'connection.js'), `// Shared API connection. No credentials or attendance records are stored here.
(() => {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      input = window.ATTENDANCE_API_ORIGIN + input;
    }
    return originalFetch(input, init);
  };
})();
`);
await fs.writeFile(path.join(output, '.nojekyll'), '');
console.log('Built GitHub Pages interface. Backend CORS and chosen access mode must be deployed before release.');
