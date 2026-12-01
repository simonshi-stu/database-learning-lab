// Usage: node learn-from-zero/check-lab.cjs <course-url-ending-in-slash>
"use strict";
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const base=new URL(process.argv[2]||"http://127.0.0.1:18764/learn-from-zero/");
const lab=new URL("lab.html",base).href;
async function openCase(page,id){
  await page.selectOption("#case",id);
  await page.waitForFunction(id=>location.hash==="#"+id&&document.querySelector("#viewer").hidden,id);
  await page.click("#action");
  await page.locator("#viewer").waitFor();
}
async function check(browser,width){
  const page=await browser.newPage({viewport:{width,height:width===390?844:900}});
  const errors=[],requests=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>requests.push(r.url()));
  await page.goto(lab+"#sql-fault");
  const ids=await page.locator("#case option").evaluateAll(xs=>xs.map(x=>x.value));
  assert.equal(new Set(ids).size,ids.length);
  for(const id of ["sql-success","sql-empty","sql-fault","sql-outbox-retry","sql-outbox-ok","sql-night-conflict","sql-night-ok","sale-create","sale-retry","sale-conflict","sale-race","sale-rollback","sale-read","sale-missing","hotel-booked","hotel-rejected","hotel-split","hotel-fault"])assert(ids.includes(id),id);
  let steps=0;
  for(const id of ids){
    await openCase(page,id);
    const buttons=page.locator("#rail button"), n=await buttons.count();
    assert(n>=3,id);
    for(let i=0;i<n;i++){
      if(i)await page.locator("#next").click();
      assert.equal(await buttons.nth(i).getAttribute("aria-current"),"step");
      assert((await page.locator("#phase").innerText()).startsWith(`第 ${i+1} / ${n} 步`));
      assert(await page.locator("#values dt").count()>0,id);
      assert(!(await page.locator("#note").innerText()).includes("undefined"),id);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),id);
    }
    assert(await page.locator("#next").isDisabled(),id);
    await page.click("#prev");
    await buttons.first().click();
    assert(await page.locator("#prev").isDisabled());
    steps+=n;
  }
  await openCase(page,"sql-fault");
  await page.click("#end");
  const result=await page.locator("#values").innerText();
  await page.click("#action"); await page.locator("#viewer").waitFor();
  await page.click("#end");assert.equal(await page.locator("#values").innerText(),result);
  await page.click("#play");await page.waitForFunction(()=>document.querySelector("#phase").textContent.startsWith("第 2 /"));
  await page.click("#play");assert.equal(await page.locator("#play").innerText(),"自动播放");
  await page.goto(base.href+"#transaction");
  await page.selectOption("#scenario","2");
  await page.locator("#onlineLab a").click();assert.equal(page.url(),lab+"?from=transaction#sql-fault");
  await page.click("#back");assert.equal(new URL(page.url()).hash,"#transaction");
  assert.deepEqual(errors,[]);
  assert(requests.some(x=>new URL(x).pathname.endsWith("/sql-wasm.wasm")));
  assert(!requests.some(x=>new URL(x).origin!==base.origin),"third-party requests during the lab");
  await page.close();console.log(`PASS ${width}px: ${ids.length} cases, ${steps} steps, isolated rerun, autoplay, return link`);
}
(async()=>{
  const browser=await chromium.launch();
  try{
    await check(browser,1280);await check(browser,390);
    const page=await browser.newPage();await page.route("**/*.wasm",route=>route.abort());
    await page.goto(lab+"#sql-fault");await page.click("#action");await page.locator("#error:not(:empty)").waitFor();
    await openCase(page,"hotel-fault");await page.click("#end");
    await page.unroute("**/*.wasm");await openCase(page,"sql-fault");await page.click("#end");await page.close();
    console.log("PASS source replay after a failed SQLite download and SQLite retry after recovery");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
