"use strict";
(() => {
  const el=id=>document.getElementById(id);
  const optionGroups=[
    ["在浏览器运行 SQLite",sqlCases],
    ["销售原项目 · 实测回放",salesReplays],
    ["酒店原项目 · 实测回放",hotelReplays]
  ];
  const all=new Map();
  for(const [label,cases] of optionGroups){
    const group=document.createElement("optgroup");group.label=label;
    for(const c of cases){all.set(c.id,c);group.append(new Option(c.title,c.id));}
    el("case").append(group);
  }
  const from=new URLSearchParams(location.search).get("from");
  let selected,frames=[],cursor=0,timer=null,revision=0;
  function buildFlow(){
    const stages=[];
    frames.forEach((f,i)=>{
      if(f.stage===frames[i-1]?.stage)return;
      const li=document.createElement("li"),label=document.createElement("span");
      label.textContent=f.stage;li.dataset.start=i;li.append(label);stages.push(li);
    });
    el("flow").replaceChildren(...stages);
  }
  function stop(){clearInterval(timer);timer=null;el("play").textContent="自动播放";}
  function paint(){
    const frame=frames[cursor];if(!frame)return;
    for(const stage of el("flow").children){
      const current=cursor>=Number(stage.dataset.start)&&(!stage.nextElementSibling||cursor<Number(stage.nextElementSibling.dataset.start));
      if(current)stage.setAttribute("aria-current","step");else stage.removeAttribute("aria-current");
    }
    el("phase").textContent=`第 ${cursor+1} / ${frames.length} 步 · ${frame.stage}`;
    el("stepTitle").textContent=frame.title;el("note").textContent=frame.note;
    el("values").replaceChildren(...Object.entries(frame.values).map(([label,value])=>{
      const row=document.createElement("div"),term=document.createElement("dt"),data=document.createElement("dd");
      term.textContent=label;data.textContent=String(value);
      const previous=frames[cursor-1]?.values;
      if(previous&&Object.hasOwn(previous,label)&&previous[label]!==value){
        const from=document.createElement("small");from.textContent=`上一步：${previous[label]} → `;
        data.prepend(from);data.className="changed";
      }
      row.append(term,data);return row;
    }));
    el("sql").textContent=frame.sql||"";el("sqlBox").hidden=!frame.sql;
    el("sourceLink").hidden=!frame.source;
    if(frame.source)el("sourceLink").href=frame.source;else el("sourceLink").removeAttribute("href");
    const last=cursor===frames.length-1;
    if(last)stop();
    el("prev").disabled=!cursor;el("next").disabled=el("end").disabled=last;
    el("play").textContent=timer?"暂停":last?"从头播放":"自动播放";
    [...el("rail").querySelectorAll("button")].forEach((b,i)=>{
      if(i===cursor)b.setAttribute("aria-current","step");else b.removeAttribute("aria-current");
    });
    const rail=el("rail"),active=rail.children[cursor];
    if(active&&rail.scrollWidth>rail.clientWidth){
      const box=rail.getBoundingClientRect(),item=active.getBoundingClientRect();
      if(item.left<box.left)rail.scrollLeft+=item.left-box.left;
      else if(item.right>box.right)rail.scrollLeft+=item.right-box.right;
    }
  }
  function select(){
    revision++;stop();frames=[];cursor=0;
    selected=all.get(location.hash.slice(1))||all.get("sql-fault");
    el("case").value=selected.id;el("viewer").hidden=true;el("error").textContent="";
    const live=selected.id.startsWith("sql-"),hotel=selected.id.startsWith("hotel-");
    el("labTitle").textContent=selected.title;
    el("mode").textContent=live?"现场执行 · 浏览器里的 SQLite":"实测回放 · "+(hotel?"酒店预订":"销售下单")+"原项目";
    el("boundary").textContent=live?"点运行后，会新建临时数据库并真正执行 SQL。单步或自动播放可查看这次执行留下的读数。数据不上传，不影响课程进度。":"这里播放固定版本 Python 原项目在测试数据库中的一次运行记录。可以前后单步，不会向真实业务系统下单或订房。";
    const fallback=live?(selected.id.includes("outbox")?"outbox":selected.id.includes("night")?"nights":"transaction"):hotel?"nights":"sale";
    el("back").href="index.html#"+(["sale","conflict","created","ok","dates","rooms","nights","transaction","outbox"].includes(from)?from:fallback);
    el("action").disabled=false;el("action").textContent=live?"运行 SQLite":"打开运行记录";
  }
  async function start(){
    stop();cursor=0;frames=[];el("viewer").hidden=true;el("error").textContent="";
    const token=++revision, c=selected;
    el("action").disabled=true;
    try{
      const next=c.steps||await runSqlCase(c.id);
      if(token!==revision)return;
      if(!next?.length)throw new Error("没有可显示的步骤");
      frames=next;el("rail").replaceChildren(...frames.map((f,i)=>{
        const li=document.createElement("li"),b=document.createElement("button");b.textContent=`${i+1} · ${f.title}`;
        b.onclick=()=>{stop();cursor=i;paint();};li.append(b);return li;
      }));
      buildFlow();el("viewer").hidden=false;el("action").textContent=c.steps?"重新回放":"重新运行 SQLite";paint();
    }catch(e){
      if(token===revision)el("error").textContent="未能运行："+e.message+"。若直接双击了本地文件，请使用 Pages 网址或本地 HTTP 静态服务器。";
    }finally{if(token===revision)el("action").disabled=false;}
  }
  el("case").onchange=()=>{location.hash=el("case").value;};
  window.addEventListener("hashchange",select);
  el("action").onclick=start;
  el("prev").onclick=()=>{stop();cursor=Math.max(0,cursor-1);paint();};
  el("next").onclick=()=>{stop();cursor=Math.min(frames.length-1,cursor+1);paint();};
  el("end").onclick=()=>{stop();cursor=frames.length-1;paint();};
  el("play").onclick=()=>{
    if(timer){stop();paint();return;}
    if(cursor===frames.length-1)cursor=0;
    timer=setInterval(()=>{cursor++;paint();},2600);paint();
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&timer){stop();paint();}});
  window.addEventListener("pagehide",stop);
  select();
})();
