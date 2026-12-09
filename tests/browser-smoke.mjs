import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:4173/',{waitUntil:'load'});
 await page.waitForFunction(()=>document.querySelector('#out').width>300&&!document.querySelector('#status').classList.contains('busy'),{},{timeout:30000});
 const preset=page.waitForEvent('download');await page.locator('#presetExport').click();const p=await preset;const data=JSON.parse(await fs.readFile(await p.path(),'utf8'));assert.equal(data.format,'sketchify-preset');
 await page.locator('#presetImport').setInputFiles({name:'preset.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});await page.waitForFunction(()=>document.querySelector('#presetStatus').textContent==='Preset loaded.');
 await page.waitForFunction(()=>!document.querySelector('#status').classList.contains('busy'));
 const download=page.waitForEvent('download');await page.locator('#btnSvg').click();const f=await download;
 const svg=await fs.readFile(await f.path(),'utf8');assert.match(svg,/<path/);assert.doesNotMatch(svg,/<image/);assert.deepEqual(errors,[]);
}finally{await browser.close();}
