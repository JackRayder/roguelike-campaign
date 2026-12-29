const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.join(__dirname,"..");
const html=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/panel.css"><style>body{margin:0;background:#33363b;color:white;font:14px Arial,sans-serif}</style></head><body><script type="module">
import {fresh,ID} from "/scripts/rules.mjs";
const clone=structuredClone;
const s={id:"arena",tokens:[{id:"boss",getFlag:(id,key)=>key==="role"?"boss":null,actor:{system:{attributes:{hp:{max:400,value:384},ac:{value:17}}}}},{id:"hero",name:"Герой 1",actor:{type:"character"}}],getFlag:(id,key)=>key==="role"?"arena":key==="state"?fresh():null};
globalThis.game={system:{id:"pf2e"},world:{id:"test-world"},user:{id:"gm1",isGM:true},users:[],scenes:[s],actors:[],combats:[]};
globalThis.foundry={utils:{deepClone:clone}};
globalThis.canvas={scene:s};
globalThis.ui={notifications:{error(){},warn(){},info(){}}};
globalThis.Hooks={on(){},once(){}};
const {open}=await import("/scripts/main.mjs");globalThis.openBossPanel=open;open();
</script></body></html>`;
function mime(filename){return filename.endsWith(".mjs")?"text/javascript":filename.endsWith(".css")?"text/css":"text/plain";}
(async()=>{
 const server=http.createServer((req,res)=>{
   if(req.url==="/"){res.writeHead(200,{"Content-Type":"text/html; charset=utf-8"});res.end(html);return;}
   const filename=path.join(root,req.url);
   if(!filename.startsWith(root)||!fs.existsSync(filename)){res.writeHead(404);res.end();return;}
   res.writeHead(200,{"Content-Type":mime(filename)});res.end(fs.readFileSync(filename));
 });
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 let browser;
 try{
   browser=await chromium.launch({executablePath:process.env.CHROMIUM_BIN||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
   const page=await browser.newPage({viewport:{width:1440,height:960}});
   const errors=[];page.on("pageerror",error=>errors.push(String(error)));
   const url="http://127.0.0.1:"+server.address().port;
   await page.goto(url);
   const p=page.locator("#flesh-massacre-panel"),title=p.locator(".fm-head h2"),body=p.locator(".fm-body"),min=p.locator("[data-act=minimize]"),close=p.locator("[data-act=close]");
   await p.waitFor();
   assert.equal(await body.isVisible(),true);
   const before=await p.boundingBox(),head=await title.boundingBox();
   const sx=head.x+50,sy=head.y+head.height/2;
   await page.mouse.move(sx,sy);await page.mouse.down();await page.mouse.move(sx-before.x+36,sy-before.y+70,{steps:10});await page.mouse.up();
   let pos=await p.boundingBox();assert.ok(Math.abs(pos.x-36)<3&&Math.abs(pos.y-70)<3,"drag failed: "+JSON.stringify(pos));
   await min.click();assert.equal(await body.isVisible(),false);let collapsed=await p.boundingBox();
   assert.ok(collapsed.width<=270.1&&collapsed.height<65,"not compact: "+JSON.stringify(collapsed));
   assert.equal(await min.getAttribute("aria-expanded"),"false");
   const head2=await title.boundingBox();await page.mouse.move(head2.x+30,head2.y+10);await page.mouse.down();await page.mouse.move(900,600,{steps:5});await page.mouse.up();
   const moved=await p.boundingBox();
   assert.ok(moved.x>800&&moved.y>500);
   await close.click();await p.waitFor({state:"detached"});
   await page.evaluate(()=>window.openBossPanel());await p.waitFor();
   assert.equal(await body.isVisible(),false);pos=await p.boundingBox();assert.ok(Math.abs(pos.x-moved.x)<2&&Math.abs(pos.y-moved.y)<2,"close/reopen position persistence");
   await page.reload();await p.waitFor();
   assert.equal(await body.isVisible(),false);pos=await p.boundingBox();assert.ok(Math.abs(pos.x-moved.x)<2&&Math.abs(pos.y-moved.y)<2,"reload position persistence");
   await min.click();assert.equal(await body.isVisible(),true);assert.equal(await min.getAttribute("aria-expanded"),"true");
   await page.setViewportSize({width:800,height:600});pos=await p.boundingBox();assert.ok(pos.x>=0&&pos.y>=0&&pos.x+pos.width<=800.1&&pos.y+pos.height<=600.1,"panel out of viewport: "+JSON.stringify(pos));
   assert.deepEqual(errors,[]);
   if(process.env.PANEL_TEST_SCREENSHOT)await page.screenshot({path:process.env.PANEL_TEST_SCREENSHOT});
   console.log("Browser UI test passed: drag, minimized strip, drag while minimized, close/reopen, reload, expand, viewport clamp.");
 } finally {await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1;});
