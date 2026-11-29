const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');
const {JSDOM}=require('jsdom');
const {load,root}=require('./helpers/dom.cjs');
const pages=['host-dashboard.html','Creating-a-dinner-event.html','dinner-event-details.html','dinner-event-details-simulator.html','my-dinners.html','my-dinner-details.html'];
for(const name of pages)test(name+' uses the shared stylesheet, shell, and valid local scripts',()=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,name),'utf8'));const d=dom.window.document;
 assert.equal(d.querySelectorAll('link[rel=stylesheet]').length,1);assert.equal(d.querySelector('link[rel=stylesheet]').getAttribute('href'),'assets/css/styles.css');
 assert.equal(d.querySelectorAll('style,[style],script:not([src])').length,0);
 assert.ok(d.querySelector('[data-site-header]'));assert.ok(d.querySelector('[data-site-footer]'));
 for(const script of d.scripts)assert.ok(fs.existsSync(path.join(root,script.getAttribute('src'))));dom.window.close();
});
test('shared mobile menu opens and closes with Escape',async t=>{
 const dom=await load('Creating-a-dinner-event.html');t.after(()=>dom.window.close());const w=dom.window,d=w.document,button=d.querySelector('.menu-toggle');
 button.style.display='inline-flex';button.click();assert.equal(button.getAttribute('aria-expanded'),'true');button.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(button.getAttribute('aria-expanded'),'false');
});
test('creation picker and optional simulator remain isolated from the registration API',async t=>{
 const create=await load('Creating-a-dinner-event.html');t.after(()=>create.window.close());const d=create.window.document;
 d.getElementById('timeToggle').click();d.querySelector('[data-minute="30"]').click();assert.equal(d.getElementById('timePanel').hidden,true);
 const sim=await load('dinner-event-details-simulator.html');t.after(()=>sim.window.close());assert.equal(sim.window.document.querySelectorAll('input[value=excused]').length,3);assert.equal(sim.window.AppAPI,undefined);
});
