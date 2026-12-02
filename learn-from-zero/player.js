"use strict";
const models = {...routes, ...foundations, ...prerequisites, ...systems};
const order = ["sale","conflict","dates","rooms","nights","transaction","outbox","ok","created","tcp","udp","handshake","window","https","index","tree","list","stack","hash","array","twosum","binary","process","lock","paging","deadlock"];
const catalog = [...lessons, ...prerequisiteLessons, ...systemLessons];
const byId = new Map(catalog.map(lesson => [lesson.id, lesson]));
const el = id => document.getElementById(id);
const node = (tag, text) => Object.assign(document.createElement(tag), {textContent:text});
const letters = "ABCDEFGH";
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
const salesBase = "https://github.com/simonshi-stu/commerce-ledger/blob/0659bd591d3b23b05f21e07609acd3dbe8f18c8b/";
const hotelBase = "https://github.com/simonshi-stu/hotel-reservation-lab/blob/7151ff8ca479b2887706ce3f2186611a06454c1b/";
const salesRefs = [
  [salesBase+"app/schemas.py#L43-L56","OrderCreate：请求号、商品号、正整数件数"],
  [salesBase+"app/main.py#L132-L134","order_create：POST /orders 调用下单函数"],
  [salesBase+"app/service.py#L76-L103","place_order：先认键，再写单、扣库存、写明细和流水"],
  [salesBase+"app/db.py#L74-L83","Database.transaction：正常提交，异常回滚"]
];
const hotelRefs = [
  [hotelBase+"hotel_demo/server.py#L113-L131","DemoWorkspace.reserve：读取表单，交给数据库"],
  [hotelBase+"hotel_sim/allocation.py#L23-L29","nights_between：列出占用的夜晚"],
  [hotelBase+"hotel_sim/allocation.py#L208-L265","Allocator.allocate：逐房检查整段入住"],
  [hotelBase+"hotel_sim/sqlite_store.py#L223-L254","SQLiteHotel.reserve：登记决定、房晚和占用"],
  [hotelBase+"hotel_sim/sqlite_store.py#L89-L105","SQLiteHotel.transaction：提交或回滚"],
  [hotelBase+"hotel_demo/server.py#L55-L62","TracedHotel._checkpoint：首晚写入后故意中断"]
];
const labNotes = {
  "sql-success":["现场 SQLite","下单、扣库存、记积分","浏览器里真的执行 SQL：三项写入一起提交"],
  "sql-empty":["现场 SQLite","库存不足","订单和积分都撤销，库存不变"],
  "sql-fault":["现场 SQLite","扣库存后模拟积分故障","看 ROLLBACK 之后几张表的读数"],
  "sql-outbox-retry":["现场 SQLite","回执丢失，再投一次","重发后积分只加一次"],
  "sql-outbox-ok":["现场 SQLite","首次投递收到回执","Outbox 标记完成，没有重发"],
  "sql-night-conflict":["现场 SQLite","跳过选房，第二晚撞房","绕过选房直接写入，撞到房晚唯一约束"],
  "sql-night-ok":["现场 SQLite","两晚均可写入","一条预订和两条房晚一起提交"],
  "sale-create":["实测回放","第一次下单：买两件茶","原项目实跑，库存 3 → 1，回 201"],
  "sale-retry":["实测回放","原样重发：拿回同一张订单","不再扣库存，订单号不变"],
  "sale-conflict":["实测回放","请求键没换，却改了数量","回 409，账本不变"],
  "sale-rollback":["实测回放","咖啡缺货，茶也一起退回","两种商品其中一种缺货，整单不创建"],
  "sale-race":["实测回放","最后一件茶，两个客户同时买","一方 201、一方 409，最终只多一单"],
  "sale-read":["实测回放","凭订单号查到首单","200 加订单详情"],
  "sale-missing":["实测回放","查询一个不存在的订单号","404，没有订单可返回"],
  "hotel-booked":["实测回放","同一间套房连住两晚","BOOKED，两条房晚落库"],
  "hotel-rejected":["实测回放","第二晚已被预订","REJECTED 落库，零新增房晚"],
  "hotel-split":["实测回放","每天都有空房，却住不满两晚","没有同一间房覆盖两晚，REJECTED"],
  "hotel-fault":["实测回放","首晚写完后出故障","整笔回滚：预订、房晚、事件都不留"]
};
const labChoices={
  transaction:["sql-success","sql-empty","sql-fault"],outbox:["sql-outbox-retry","sql-outbox-ok"],
  sale:["sale-create","sale-race"],conflict:["sale-retry","sale-conflict"],created:["sale-create","sale-race"],
  ok:["sale-read","sale-missing"],dates:["hotel-booked","hotel-booked","hotel-booked"],
  rooms:["hotel-booked","hotel-split"],nights:["hotel-booked","hotel-rejected","hotel-fault"]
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
  const done = order.filter(id=>completed.has(id)).length;
  el("progress").textContent = `已看完：${done} / ${order.length} 课`;
  for (const a of el("navlist").querySelectorAll("a")) {
    const mark=a.querySelector(".done"), done=completed.has(a.hash.slice(1));
    mark.textContent=done?"✓":""; mark.setAttribute("aria-label",done?"已看完":"未看完");
  }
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
function bareLink(href, download) {
  const a=document.createElement("a"); a.href=href; if (download) a.download=download; return a;
}
function labLink(from, target) {
  return bareLink(`lab.html?from=${from}#${target}`);
}
function quizzesOf(l) {
  if (l.quizzes) return l.quizzes;
  return l.quiz ? [{prompt:l.quiz, options:l.options}] : [];
}
function interviewsOf(l) {
  if (l.interviews) return l.interviews;
  return l.ask ? [{ask:l.ask, answer:l.answer}] : [];
}
function heading(text) { return node("h3",text); }

function buildNav() {
  const nav=el("navlist"); const groups=new Map();
  for (const id of order) {
    const l=byId.get(id);
    if (!groups.has(l.group)) {const section=node("section","");section.append(node("strong",l.group));groups.set(l.group,section);nav.append(section);}
    const a=document.createElement("a"); a.href="#"+id; const mark=node("span",""); mark.className="done"; mark.setAttribute("aria-label","未看完");
    a.append(mark, document.createTextNode(l.title));
    groups.get(l.group).append(a);
  }
}

function renderQuizzes(l) {
  const list=el("quizzes"); list.replaceChildren();
  quizzesOf(l).forEach((quiz, q) => {
    const card=node("div",""); card.className="quiz"; card.dataset.index=String(q);
    const head=node("div",""); head.className="quiz-head"; head.append(node("span",String(q+1)), heading(quiz.prompt)); head.firstChild.className="qnum";
    const options=node("fieldset",""); options.className="options";
    const legend=node("legend",`第 ${q+1} 题`); legend.className="visually-hidden"; options.append(legend);
    quiz.options.forEach(([label],i)=>{
      const row=node("label",""); row.className="option";
      const box=document.createElement("input"); box.type="checkbox"; box.value=String(i);
      const key=node("span",letters[i]); key.className="key";
      const text=node("span",label); text.className="text";
      row.append(box,key,text); options.append(row);
    });
    const actions=node("div",""); actions.className="quiz-actions";
    const check=node("button","核对选择"); check.type="button";
    const verdict=node("span",""); verdict.setAttribute("role","status");
    actions.append(check,verdict);
    card.append(head,options,actions); list.append(card);
    const reset=()=>{card.classList.remove("checked"); verdict.textContent=""; verdict.className="verdict";
      for (const row of options.querySelectorAll(".option")) {row.classList.remove("is-right","is-wrong","is-missed","muted","selected"); row.querySelector(".why")?.remove();}};
    options.onchange=()=>{ if(card.classList.contains("checked")) reset(); for (const row of options.querySelectorAll(".option")) row.classList.toggle("selected", row.querySelector("input").checked); };
    check.onclick=()=>{
      reset();
      const rows=[...options.querySelectorAll(".option")]; let wrong=0;
      quiz.options.forEach(([,right,why],i)=>{
        const row=rows[i], picked=row.querySelector("input").checked;
        const note=node("span",why); note.className="why"; row.append(note);
        if (right && picked) row.classList.add("is-right");
        else if (right) row.classList.add("is-missed");
        else if (picked) row.classList.add("is-wrong");
        else row.classList.add("muted");
        if (picked!==right) wrong++;
      });
      card.classList.add("checked");
      verdict.textContent=wrong?`还有 ${wrong} 处不对`:"全部正确 ✓";
      verdict.className="verdict "+(wrong?"miss":"ok");
    };
  });
}

function renderInterviews(l) {
  const list=el("interviews"); list.replaceChildren();
  interviewsOf(l).forEach((item, i) => {
    const card=node("div",""); card.className="iv";
    const q=node("div",""); q.className="iv-q"; q.append(node("span","面试官"), heading(item.ask)); q.firstChild.className="iv-badge";
    const toggle=node("button","先自己想 · 展开参考回答"); toggle.type="button"; toggle.className="iv-toggle";
    const answer=node("div",""); answer.className="iv-answer"; answer.id=`answer-${l.id}-${i}`; answer.append(node("p",item.answer));
    toggle.setAttribute("aria-expanded","false"); toggle.setAttribute("aria-controls",answer.id);
    if (item.followUp) {
      const follow=node("div",""); follow.className="iv-follow";
      const fq=node("div",""); fq.className="iv-q"; fq.append(node("span","追问"), heading(item.followUp.ask)); fq.firstChild.className="iv-badge follow";
      follow.append(fq, node("p",item.followUp.answer)); answer.append(follow);
    }
    toggle.onclick=()=>{
      const open=card.classList.toggle("open");
      toggle.textContent=open?"收起参考回答":"先自己想 · 展开参考回答";
      toggle.setAttribute("aria-expanded",String(open));
    };
    card.append(q,toggle,answer); list.append(card);
  });
}

function renderDigest(l, id) {
  const out=el("digest"); out.replaceChildren(); const deep=l.deep || {};
  if (deep.lead) { const p=node("p",deep.lead); p.className="section-note"; out.append(p); }
  if (deep.compare?.length) {
    const wrap=node("div",""); wrap.append(heading(deep.compareTitle || "教学模型 vs 原项目"));
    const table=node("table",""); table.className="compare";
    const thead=node("thead",""), tr=node("tr","");
    (deep.compareHead || ["看哪里","教学模型","真实系统"]).forEach(h=>tr.append(node("th",h))); thead.append(tr); table.append(thead);
    const tbody=node("tbody","");
    for (const [dim, a, b] of deep.compare) { const row=node("tr",""); row.append(node("td",dim), node("td",a), node("td",b)); tbody.append(row); }
    table.append(tbody); const wrapTable=node("div",""); wrapTable.className="tablewrap"; wrapTable.append(table); wrap.append(wrapTable); out.append(wrap);
  }
  if (deep.snippet) {
    const wrap=node("div",""); wrap.append(heading(deep.snippetTitle || "原项目里关键的一段"));
    const win=node("div",""); win.className="codewindow";
    const bar=node("div",""); bar.className="codewindow-bar"; bar.append(node("code",deep.snippet.file));
    if (deep.snippet.href) bar.append(link("查看固定版本源码 →",deep.snippet.href));
    const pre=node("pre",""); pre.tabIndex=0; pre.append(highlightCode(deep.snippet.code,"py")); win.append(bar,pre); wrap.append(win);
    if (deep.snippet.note) { const n=node("p",deep.snippet.note); n.className="codewindow-note"; wrap.append(n); }
    out.append(wrap);
  }
  if (deep.pitfalls?.length) {
    const wrap=node("div",""); wrap.append(heading(deep.pitfallTitle || "常见误区 · 面试官会追问的点"));
    const ul=node("ul",""); ul.className="pitfalls";
    for (const item of deep.pitfalls) { const li=node("li"); li.append(html(item)); ul.append(li); }
    wrap.append(ul); out.append(wrap);
  }
  if (deep.extras?.length) {
    const wrap=node("div",""); wrap.append(heading("延伸阅读"));
    const ul=node("ul",""); ul.className="extras";
    for (const [title,text] of deep.extras) { const li=node("li"); li.append(node("b",title), html(text)); ul.append(li); }
    wrap.append(ul); out.append(wrap);
  }
  const links=[]; const seen=new Set();
  for (const target of [...(labChoices[id]||[]), ...(deep.labs||[])]) if (!seen.has(target)) { seen.add(target); links.push(target); }
  if (links.length) {
    const wrap=node("div",""); wrap.append(heading("继续动手 · 不用安装"));
    const list=node("div",""); list.className="links";
    for (const target of links) {
      const [kind,title,note]=labNotes[target]||["在线实验","",""];
      const a=labLink(id,target); a.setAttribute("aria-label",`打开实验：${title}`); const tag=node("span",kind); tag.className="kind"+(kind==="现场 SQLite"?" sql":"");
      const body=node("span",""); body.className="body"; body.append(node("b",title), node("span",note));
      a.append(tag,body,node("span","→")); a.lastChild.className="go"; list.append(a);
    }
    wrap.append(list); out.append(wrap);
  }
  const downloads=downloadLinks(id);
  if (downloads.length) {
    const wrap=node("div",""); wrap.append(heading("下载到本机运行"));
    const list=node("div",""); list.className="links";
    for (const [label,href,name,note] of downloads) {
      const a=bareLink(href,name); const tag=node("span","下载"); tag.className="kind dl";
      const body=node("span",""); body.className="body"; body.append(node("b",label), node("span",note));
      a.append(tag,body,node("span","↓")); a.lastChild.className="go"; list.append(a);
    }
    wrap.append(list); out.append(wrap);
  }
  const refs=sourceRefs(id);
  if (refs.length) {
    const d=node("details",""); d.className="source-refs"; d.append(node("summary","源码定位 · 固定提交"));
    const ul=node("ul",""); for (const [href,label] of refs) {const li=node("li","");li.append(link(label,href));ul.append(li);} d.append(ul); out.append(d);
  }
}
// Minimal inline markup: **bold** and `code` only.
function html(text) {
  const frag=document.createDocumentFragment(); const re=/(\*\*[^*]+\*\*|`[^`]+`)/g; let end=0;
  for (const m of text.matchAll(re)) {
    frag.append(text.slice(end,m.index));
    if (m[0].startsWith("**")) frag.append(node("strong",m[0].slice(2,-2))); else frag.append(node("code",m[0].slice(1,-1)));
    end=m.index+m[0].length;
  }
  frag.append(text.slice(end)); return frag;
}
function downloadLinks(id) {
  const sale=["sale","conflict","created","ok"].includes(id), hotel=["dates","rooms","nights"].includes(id);
  const out=[];
  if (sale || hotel) {
    const file=sale?"sales_source_lab.py":"hotel_source_lab.py";
    out.push([file,file,file,"在固定版本的原项目上实跑，检查真实 SQLite 表；需要 Python 和 Git。"]);
  } else if (["transaction","outbox"].includes(id)) {
    out.push(["真实项目实验.py","真实项目实验.py","project_lab.py","本机真的执行 SQLite；积分表和 Outbox 是教学扩展，不是销售原项目功能。"]);
  }
  if (["array","twosum","binary","rooms","sale"].includes(id)) {
    out.push(["编程练习.py","编程练习.py","practice.py","Python starter、公开样例与边界测试，本地 unittest 运行。"]);
  }
  return out;
}
function sourceRefs(id) {
  const sale=["sale","conflict","created","ok"].includes(id), hotel=["dates","rooms","nights"].includes(id);
  if (sale) { const refs=[...salesRefs]; if (id==="ok") refs.push([salesBase+"app/main.py#L143-L146","order_get：按订单号读详情"]); return refs; }
  if (hotel) { const refs=[...hotelRefs]; refs.push([hotelBase+"hotel_sim/sqlite_schema.py#L22-L29","active_room_nights：一间房的同一晚只允许一个当前占用"]); return refs; }
  if (id==="transaction") return [[salesBase+"app/db.py#L74-L83","Database.transaction：BEGIN IMMEDIATE，正常提交，异常回滚"],
    [salesBase+"app/service.py#L79-L103","place_order：用 with db.transaction() 包住写单、扣库存、写明细和流水"]];
  return [];
}

function showLesson() {
  const key=location.hash.slice(1);
  const id=byId.has(key)?key:"transaction";
  const l=byId.get(id), model=models[id], lines=listing(model.fn);
  document.title=l.title+" · 后端从零学";
  for (const a of el("navlist").querySelectorAll("a")) {
    if(a.hash==="#"+id) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
  }
  el("label").textContent=`${l.group} · 第 ${order.indexOf(id)+1} 课`;
  const chips=el("chips"); chips.replaceChildren();
  if (l.level) { const c=node("span",l.level); c.className="chip level-"+l.level; chips.append(c); }
  for (const tag of l.tags||[]) { const c=node("span",tag); c.className="chip tag"; chips.append(c); }
  el("title").textContent=l.title; el("scene").textContent=l.question; el("term").textContent=l.concept; el("limit").textContent=l.boundary;
  el("watch").textContent=l.input;
  selectTab("run");
  el("tab-quiz").replaceChildren(document.createTextNode("理解检查"), badge(quizzesOf(l).length));
  el("tab-ask").replaceChildren(document.createTextNode("面试追问"), badge(interviewsOf(l).length));
  el("tab-deep").replaceChildren(document.createTextNode(l.deep?.label || "对照与延伸"));
  renderQuizzes(l); renderInterviews(l); renderDigest(l, id);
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
    const target=labChoices[id]?.[select.selectedIndex];
    const entry=target?link("在浏览器里看真实结果 →",`lab.html?from=${id}#${target}`):null;
    el("onlineLab").hidden=!entry;
    el("onlineLab").replaceChildren(...(entry?[document.createTextNode("不想装环境？"),entry]:[]));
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
function badge(count) { const b=node("span",String(count)); b.className="count"; return b; }
function selectTab(name) {
  for (const tab of document.querySelectorAll(".tab")) {
    const on=tab.dataset.tab===name; tab.setAttribute("aria-selected",String(on)); tab.tabIndex=on?0:-1;
  }
  for (const panel of document.querySelectorAll(".tabpanel")) panel.hidden=panel.id!=="panel-"+name;
}
for (const tab of document.querySelectorAll(".tab")) tab.addEventListener("click",()=>selectTab(tab.dataset.tab));
document.querySelector(".tabs").addEventListener("keydown",event=>{
  if (!["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
  const tabs=[...document.querySelectorAll(".tab")], current=tabs.indexOf(document.activeElement); if(current<0) return;
  const next=event.key==="Home"?0:event.key==="End"?tabs.length-1:(current+(event.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;
  event.preventDefault(); tabs[next].focus(); selectTab(tabs[next].dataset.tab);
});
buildNav();
// On a phone the lesson comes first; the directory is one tap away.
if (matchMedia("(max-width: 800px)").matches) el("directory").open=false;
matchMedia("(max-width: 640px)").addEventListener("change", event=>{
  el("sourceWrap").open=!event.matches;
});
if(matchMedia("(max-width: 800px)").matches) el("directory").open=false;
el("navlist").addEventListener("click",e=>{if(e.target.closest("a") && matchMedia("(max-width: 800px)").matches) el("directory").open=false;});
window.addEventListener("hashchange",showLesson);
showLesson();
