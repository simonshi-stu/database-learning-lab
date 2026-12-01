// Run with Node 18+. No packages, HTTP or database required.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const observed = [];
const context = vm.createContext({structuredClone, record(tag, note, state) {
  observed.push({tag, note, state:structuredClone(state)});
}});
for (const file of ["routes","foundations","prerequisites","lessons"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, file+".js"),"utf8"),context,{filename:file+".js"});
}
const models = vm.runInContext("({...routes,...foundations,...prerequisites})",context);
const plain = value => JSON.parse(JSON.stringify(value));
let cases = 0, frames = 0;
for (const [id, {fn, inputs}] of Object.entries(models)) {
  const text = fn.toString();
  const anchors = [...text.matchAll(/\/\/ @(\w+)\s*$/gm)].map(m=>m[1]);
  assert.equal(new Set(anchors).size,anchors.length,id+" duplicate anchor");
  const readable = text.split("\n").filter(line=>!line.trimStart().startsWith("record(")).join("\n");
  const standalone = vm.runInNewContext("("+readable+")",{structuredClone});
  for (const input of inputs) {
    cases++; observed.length=0;
    const result=fn(...structuredClone(input.args));
    assert.deepEqual(plain(standalone(...structuredClone(input.args))),plain(result),id+" code differs");
    assert.ok(observed.length>1,id+" insufficient steps");
    for(const {tag,note,state} of observed) {
      assert.ok(anchors.includes(tag) && note && Object.keys(state).length,id+":"+tag);
      frames++;
    }
  }
}
const run = (id,i) => plain(models[id].fn(...structuredClone(models[id].inputs[i].args)));
assert.deepEqual(run("transaction",0),{orders:1,stock:0,points:10});
assert.deepEqual(run("transaction",1),{orders:0,stock:0,points:0});
assert.deepEqual(run("transaction",2),{orders:0,stock:1,points:0});
assert.deepEqual(run("sale",0),{status:201,tables:{orders:["order-002"],stock:0,items:[1],sales:[-1]}});
assert.deepEqual(run("sale",1),{status:409,tables:{orders:["order-001"],stock:0,items:[1],sales:[-1]}});
assert.deepEqual(run("conflict",0),{status:200,body:{id:101,qty:1}});
assert.equal(run("conflict",1).status,409);
assert.deepEqual(run("dates",0),[2,3]);assert.deepEqual(run("dates",1),[2]);assert.equal(run("dates",2),"日期无效");
assert.deepEqual(run("rooms",0),["102"]);assert.deepEqual(run("rooms",1),[]);
assert.deepEqual(run("nights",0),{booking:"BOOKED",nights:[2,3]});
assert.deepEqual(run("nights",1),{booking:"REJECTED",nights:[]});
assert.deepEqual(run("nights",2),{booking:null,nights:[]});
assert.deepEqual([run("ok",0).status,run("ok",1).status],[200,404]);
assert.deepEqual([run("created",0).status,run("created",1).status],[201,409]);
assert.equal(run("outbox",0).points,10);assert.equal(run("outbox",1).points,10);
assert.deepEqual([run("tcp",0),run("tcp",1)],[1,2]);
assert.deepEqual([run("udp",0),run("udp",1)],[["A","C"],"A"]);
assert.deepEqual([run("index",0),run("index",1)],["406","406"]);
assert.deepEqual([run("tree",0),run("tree",1)],[[30],[20,30]]);
assert.deepEqual([run("array",0),run("array",1),run("array",2)],["301","408",null]);
assert.deepEqual(run("twosum",1),[0,1]);assert.deepEqual(plain(models.twosum.fn([3],6)),[]);
assert.deepEqual([run("binary",0),run("binary",1),models.binary.fn([],40)],[3,-1,-1]);
console.log(`${Object.keys(models).length} lessons, ${cases} inputs, ${frames} observed steps; standalone results and boundary checks passed.`);
