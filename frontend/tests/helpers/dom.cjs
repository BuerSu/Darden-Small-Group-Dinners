const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM,requestInterceptor,VirtualConsole}=require('jsdom');
const root=path.resolve(__dirname,'../../public');
const localResources = { interceptors: [requestInterceptor(request => {
  const parsed = new URL(request.url);
  assert.equal(parsed.origin, 'https://darden.test', 'No third-party runtime requests');
  const target = path.resolve(root, '.' + parsed.pathname);
  assert.ok(target.startsWith(root + path.sep));
  return new Response(fs.readFileSync(target), { headers: { 'Content-Type': target.endsWith('.css') ? 'text/css' : 'application/javascript' } });
})] };
async function load(file, query = '', options = {}) {
  const errors = [];
  const console = new VirtualConsole(); console.on('jsdomError', error => errors.push(error));
  const dom = new JSDOM(fs.readFileSync(path.join(root, file), 'utf8'), {
    url: `https://darden.test/${file}${query}`, resources: localResources, runScripts: 'dangerously',
    pretendToBeVisual: true, virtualConsole: console,
    beforeParse(window) {
      window.structuredClone = structuredClone;
      if(options.now){
        const NativeDate=window.Date;
        window.Date=class extends NativeDate {
          constructor(...args){super(...(args.length?args:[options.now()]));}
          static now(){return options.now();}
        };
      }
      for(const [key,value] of Object.entries(options.storage || {}))window.localStorage.setItem(key,value);
      window.HTMLElement.prototype.scrollIntoView = function () {};
      window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      window.HTMLDialogElement.prototype.close = function () { this.open = false; };
    }
  });
  await new Promise(resolve => dom.window.addEventListener('load', resolve));
  assert.deepEqual(errors.map(e => e.message), []);
  return dom;
}
module.exports={load,root};
