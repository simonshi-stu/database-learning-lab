"use strict";
const models = {...routes, ...foundations, ...prerequisites};
const order = ["sale","conflict","dates","rooms","nights","transaction","outbox","ok","created","tcp","udp","index","tree","array","twosum","binary"];
const catalog = [...lessons, ...prerequisiteLessons];
const byId = new Map(catalog.map(lesson => [lesson.id, lesson]));
const el = id => document.getElementById(id);
const node = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
const glossary = {
  sale:"request 是顾客的请求，item 是其中一种商品，quantity 是件数。saved 是已保存的账本，draft 是暂写的副本。",
  conflict:"quantity 是这次要买的件数；previous 是取单号查到的旧记录。Map 是按编号找记录的小表。",
  dates:"checkIn 和 checkOut 是入住日和退房日；day < checkOut 表示还未到退房日。",
  rooms:"firstNight 和 secondNight 是两张空房清单；includes 表示「这张清单里有没有」。",
  nights:"occupied 是别人已占的夜晚；failAfterNight 是故障开关。null 表示没有本次预订记录。",
  transaction:"stock 是库存，pointsFail 是积分故障开关。structuredClone 复制原账本；修改草稿不会改到原件。",
  outbox:"received 记下已收过的事件号；sender 是发送方看到的状态。",
  ok:"exists 表示订单存在；get 是按订单号取记录。",created:"stock 是可售件数；status 是要返回的状态码。",
  tcp:"start 是到达数据的起始序号；nextByte 是还没交付给应用的下一个序号。",
  tree:"leaf 是叶子，keys 是叶子上的订单号，next 指向相邻叶子；separator 是路标。",
  twosum:"index 是当前位置，needed 是还差多少钱；seen 记着此前见过的金额和位置。",
  binary:"left 和 right 是还有可能的两端，middle 是中间的位置。"
};
function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* The player also works without storage. */ }
}
const old = load("learn01-v1", []);
const completed = new Set(Array.isArray(old) ? old : []);
function progress() {
  el("progress").textContent = `已看完：${order.filter(id=>completed.has(id)).length} / ${order.length} 课`;
}
function markDone(id) {
  if (completed.has(id)) return;
  const otherTabs = load("learn01-v1", []);
  if (Array.isArray(otherTabs)) otherTabs.forEach(key => completed.add(key));
  completed.add(id); save("learn01-v1", [...completed]); progress();
}
let observing = null;
function record(tag, explanation, state, writes={}) {
  if (observing) observing.push(structuredClone({tag, explanation, state, writes}));
}
function runModel(model, scenario) {
  const frames = [];
  observing = frames;
  try { model.fn(...structuredClone(model.inputs[scenario].args)); } finally { observing = null; }
  return frames;
}
function format(value) {
  if (Array.isArray(value)) return value.length ? value.map(format).join("、") : "空";
  if (value === true) return "是";
  if (value === false) return "否";
  if (value === null) return "无";
  if (value === "") return "空字符串";
  return String(value);
}
function link(label, href, download) {
  const a=node("a",label); a.href=href;
  if (download) a.download=download;
  return a;
}
const labChoices={
  transaction:["sql-success","sql-empty","sql-fault"],outbox:["sql-outbox-retry","sql-outbox-ok"],
  sale:["sale-create","sale-race"],conflict:["sale-retry","sale-conflict"],created:["sale-create","sale-race"],
  ok:["sale-read","sale-missing"],dates:["hotel-booked","hotel-booked","hotel-booked"],
  rooms:["hotel-booked","hotel-split"],nights:["hotel-booked","hotel-rejected","hotel-fault"]
};
function labLink(id, scenario) {
  const target=labChoices[id]?.[scenario];
  if (!target) return null;
  const label=target.startsWith("sql-")?"在浏览器运行真实 SQLite →":id==="dates"?"看原项目怎样记录两晚住宿 →":target==="sale-create"?"看原项目怎样创建一笔订单 →":"播放原项目的真实运行记录 →";
  return link(label,`lab.html?from=${id}#${target}`);
}
function sources(id) {
  const out=el("refs"); out.replaceChildren();
  const sale=["sale","conflict","created","ok"].includes(id);
  const hotel=["dates","rooms","nights"].includes(id);
  if (sale || hotel) {
    const refs=sale ? [...salesRefs] : [...hotelRefs];
    if (id==="ok") refs.push([salesBase+"app/main.py#L143-L146","order_get：按订单号读详情"]);
    if (hotel) refs.push([hotelBase+"hotel_sim/sqlite_schema.py#L22-L29","active_room_nights：一间房的同一晚只允许一个当前占用"]);
    out.append(node("p",sale?"销售原项目 · 0659bd591d3b23b05f21e07609acd3dbe8f18c8b":"酒店原项目 · 7151ff8ca479b2887706ce3f2186611a06454c1b"));
    const ul=node("ul",""); for (const [href,label] of refs) {const li=node("li","");li.append(link(label,href));ul.append(li);} out.append(ul);
    const file=sale?"sales_source_lab.py":"hotel_source_lab.py";
    out.append(link("下载本机实验：执行上面的原项目，检查真实 SQLite 表",file,file));
    out.append(node("p","此按钮只下载脚本。运行还需要固定提交的原项目；环境、命令和预期结果见复跑说明。"));
  } else if (["transaction","outbox"].includes(id)) {
    out.append(node("p","教学扩展：本机真的执行 SQLite，但积分表和 Outbox 不是销售原项目功能。"));
    out.append(link("下载本机 SQLite 教学实验","真实项目实验.py","project_lab.py"));
  } else {
    out.append(node("p","这是独立的基础课，不是对业务项目网络、数据库或线上性能的测量。"));
  }
  if (["array","twosum","binary","rooms","sale"].includes(id)) {
    const p=node("p","先读完并运行，再做练习："); p.append(link("Python starter、公开样例与边界测试（本地运行）","编程练习.py","practice.py"));out.append(p);
  }
  out.append(link("复跑说明及已知边界","README.md"));
}
function buildNav() {
  const nav=el("navlist"); const groups=new Map();
  for (const id of order) {
    const l=byId.get(id);
    if (!groups.has(l.group)) {const section=node("section","");section.append(node("strong",l.group));groups.set(l.group,section);nav.append(section);}
    groups.get(l.group).append(link(l.title,"#"+id));
  }
}
function showLesson() {
  const key=location.hash.slice(1);
  const id=byId.has(key)?key:"transaction";
  const l=byId.get(id), model=models[id], lines=listing(model.fn);
  document.title=l.title+" · 后端从零学";
  for (const a of el("navlist").querySelectorAll("a")) {
    if(a.hash==="#"+id) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
  }
  const text={label:l.group,title:l.title,scene:l.question,term:l.concept,limit:l.boundary,watch:l.input,
    prompt:l.quiz,ask:l.ask,answer:l.answer,words:glossary[id] || "读法：从函数的第一行往下看。return 表示把本次结果交给调用者。"};
  for(const [name,value] of Object.entries(text)) el(name).textContent=value;
  for(const name of ["quizbox","interview","evidence"]) el(name).open=false;
  el("copycode").parentElement.open=false;
  el("options").replaceChildren();el("feedback").replaceChildren();
  l.options.forEach(([label],i)=>{
    const row=node("label",""), box=document.createElement("input");row.className="option"; box.type="checkbox";box.value=String(i);
    row.append(box,document.createTextNode(String.fromCharCode(65+i)+"．"+label));el("options").append(row);
  });
  el("check").onclick=()=>{
    const boxes=el("options").querySelectorAll("input");
    const ok=l.options.every(([,right],i)=>boxes[i].checked===right);
    const list=node("ul","");
    l.options.forEach(([,right,why],i)=>list.append(node("li",`${String.fromCharCode(65+i)} ${right?"正确":"不正确"}：${why}`)));
    el("feedback").replaceChildren(node("strong",ok?"选对了。":"对照下面的理由，可以再选一次。"),list);
  };
  sources(id);
  const nextId=order[(order.indexOf(id)+1)%order.length];
  el("advance").href="#"+nextId;el("advance").textContent="下一课："+byId.get(nextId).title+" →";
  const select=el("scenario"), source=el("source");
  select.replaceChildren(...model.inputs.map((s,i)=>new Option(s.label,String(i))));
  const tags=installListing(source,lines);
  const narrow=matchMedia("(max-width: 640px)");
  el("sourceWrap").open=!narrow.matches;
  el("sourceWrap").ontoggle=()=>revealLine(source,source.querySelector('[aria-current="step"]'));
  const store="learn01-reader-v2:"+id;
  const resume=load(store,null);
  if (Number.isInteger(resume?.scenario) && model.inputs[resume.scenario]) select.selectedIndex=resume.scenario;
  function sample() {
    const args=model.inputs[select.selectedIndex].args.map(arg=>JSON.stringify(arg)).join(", ");
    const call=`${model.fn.name}(${args})`;
    el("sampleCall").textContent=call;
    el("copycode").textContent=lines.map(x=>x.text).join("\n")+`\n\nconsole.log(${call});`;
    el("copyStatus").textContent="";
    const entry=labLink(id,select.selectedIndex);
    el("onlineLab").hidden=!entry;
    el("onlineLab").replaceChildren(...(entry?[entry]:[]));
    el("refs").querySelector(".lab-entry")?.remove();
    if(entry) {
      const p=node("p","在线学习，无需安装：");p.className="lab-entry";p.append(entry.cloneNode(true));el("refs").prepend(p);
    }
  }
  el("copy").onclick=async()=>{
    const plain=el("copycode");
    try {
      await navigator.clipboard.writeText(plain.textContent);
      el("copyStatus").textContent="已复制函数和本次调用";
    } catch {
      plain.parentElement.open=true;plain.focus();
      const range=document.createRange();range.selectNodeContents(plain);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      el("copyStatus").textContent="已选中完整示例，可用系统复制命令";
    }
  };
  let frames=[], index=-1;
  if(Number.isInteger(resume?.index) && resume.index>=0){
    frames=runModel(model,select.selectedIndex);
    const oldPilotTags={
      transaction:[
        ["initialBalance","addDraftOrder","deductStock","addDraftPoints","returnCommitted"],
        ["initialBalance","addDraftOrder","rollbackOnEmptyStock"],
        ["initialBalance","addDraftOrder","deductStock","rollbackOnPointsFailure"]],
      conflict:[
        ["originalOrder","retryRequest","findOriginalOrder","returnOriginalOrder"],
        ["originalOrder","retryRequest","findOriginalOrder","returnConflict"]]
    };
    const tag=resume.tag ?? oldPilotTags[id]?.[select.selectedIndex]?.[resume.index];
    let visit=0;
    const matched=frames.findIndex(f=>f.tag===tag && ++visit===(resume.visit ?? 1));
    index=matched>=0?matched:Math.min(resume.index,frames.length-1);
  }
  function paint() {
    const active=source.querySelector('[aria-current="step"]');if(active) active.removeAttribute("aria-current");
    el("changes").replaceChildren();
    el("prev").disabled=index<=0;el("next").disabled=index<0||index>=frames.length-1;el("end").disabled=el("next").disabled;
    el("position").textContent=index<0?"未运行":`第 ${index+1} / ${frames.length} 步`;
    if(index<0){
      source.scrollTop=0;source.scrollLeft=0;
      for(const key of ["divider","lineNumber","frameKind","snippet","effect"]) el(key).textContent="";
      el("trace").textContent="点「运行代码」从第一步开始。箭头指向当前执行行。";return;
    }
    const frame=frames[index], row=tags.get(frame.tag);
    row.setAttribute("aria-current","step");
    revealLine(source,row);
    el("divider").textContent=" · ";
    el("lineNumber").textContent=`第 ${row.dataset.line} 行`;
    const statement=row.querySelector("code").textContent.trim();
    el("frameKind").textContent=["initialBalance","originalOrder"].includes(frame.tag)?"初始状态":statement.startsWith("return ")?"返回结果":"";
    el("snippet").replaceChildren(highlightCode(statement));
    el("snippet").scrollLeft=0;
    el("trace").textContent=frame.explanation;
    const changes=Object.entries(frame.writes);
    el("effect").textContent=changes.length ? "这一步改变了："+changes.map(([key,[before,after]])=>`${key} ${format(before)} → ${format(after)}`).join("；") : "没有改数据。";
    for(const [label,value] of Object.entries(frame.state)) {
      const entry=node("div",""), dd=node("dd",format(value));
      if(Object.hasOwn(frame.writes,label)) dd.className="changed";
      // Returning the saved ledger discards a draft; it does not write inventory.
      const before=frames[index-1]?.state;
      if (id==="transaction" && frame.tag.startsWith("rollbackOn") && before && typeof value==="number" && before[label]!==value){
        dd.textContent=`${format(before[label])}（草稿） → ${format(value)}（已保存）`;
      }
      entry.append(node("dt",label),dd);el("changes").append(entry);
    }
    if(index===frames.length-1) markDone(id);
  }
  function update(){
    const tag=frames[index]?.tag;
    const visit=frames.slice(0,index+1).filter(frame=>frame.tag===tag).length;
    save(store,{scenario:select.selectedIndex,index,tag,visit});paint();
  }
  select.onchange=()=>{frames=[];index=-1;sample();update();};
  el("run").onclick=()=>{
    frames=runModel(model,select.selectedIndex);index=0;update();
  };
  el("prev").onclick=()=>{index--;update();};el("next").onclick=()=>{index++;update();};
  el("end").onclick=()=>{index=frames.length-1;update();};
  sample();paint();progress();
}
buildNav();
matchMedia("(max-width: 640px)").addEventListener("change", event=>{
  el("sourceWrap").open=!event.matches;
});
if(matchMedia("(max-width: 800px)").matches) el("directory").open=false;
el("navlist").addEventListener("click",e=>{if(e.target.closest("a") && matchMedia("(max-width: 800px)").matches) el("directory").open=false;});
window.addEventListener("hashchange",showLesson);
showLesson();
