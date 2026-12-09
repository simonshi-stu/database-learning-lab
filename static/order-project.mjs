import {makeZip} from "./project-zip.mjs";
const $ = id => document.getElementById(id);
const KEY = "order-project-workspace-v1";
let db, current, changeLock = false, worker, serial = 0;
let state = {drafts: {}, passed: {}, last: null};
try { const saved = JSON.parse(localStorage.getItem(KEY)); if (saved?.drafts && saved?.passed) state = saved; } catch { /* start clean */ }
state.read ??= {}; state.tries ??= {};
// 每章的练习方式：大部分是补 TODO，部署章是在完整清单里找错。
const modes = {deploy: "找错题：这份清单已经写完整，但有 2 处会让部署出问题。对照「示例」找出来再改。"};
const defaultMode = "补全题：起始文件里标了 TODO 的地方要你自己写，其他代码是给好的脚手架。";
const editor = globalThis.CodeMirror?.fromTextArea($("project-editor"), {lineNumbers:true, indentUnit:4, tabSize:4, lineWrapping:true, theme:"default"});
const read = () => editor?.getValue() ?? $("project-editor").value;
function set(value) {
  changeLock = true;
  try {
    if (editor) { editor.setOption("mode", current.file.endsWith(".py") ? "python" : current.file.endsWith(".sql") ? "text/x-sql" : {name:"javascript", json:true}); editor.setValue(value); editor.clearHistory(); }
    else $("project-editor").value = value;
  } finally { changeLock = false; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); $("project-save").textContent = "已保存在此浏览器"; }
  catch { $("project-save").textContent = "未能保存，请下载备份"; }
}
const stopWorker = () => { serial++; worker?.terminate(); worker = null; };
function remember() { if (current && !changeLock) { state.drafts[current.id] = read(); save(); } }
if (editor) editor.on("change", remember); else $("project-editor").addEventListener("input", remember);
const before = ch => db.chapters.slice(0, db.chapters.indexOf(ch));
const missing = ch => before(ch).filter(c => !Object.hasOwn(state.passed, c.id));
function notice(msg) { $("project-notice").hidden = !msg; $("project-notice").textContent = msg || ""; }
function list(id, items) {
  const container = $(id); container.replaceChildren();
  for (const item of items ?? []) { const li = document.createElement("li"); li.textContent = item; container.append(li); }
}
// 指向线上入门课（learn-from-zero）里确实存在的课。
const bridges = [
  [["sale","最后一件卖给谁"],["transaction","事务与回滚"]],
  [["transaction","事务与回滚"],["conflict","HTTP 409 · 同键改数量"]],
  [["created","HTTP 201 · 创建成功"],["conflict","HTTP 409 · 同键改数量"]],
  [["ok","HTTP 200 · 读取成功"],["process","进程调度与上下文切换"]],
  [["ok","HTTP 200 · 读取成功"],["process","进程调度与上下文切换"]],
  [["nights","房晚也要一起提交"],["outbox","Outbox 和重试"]]
];
const passedCh = ch => Object.hasOwn(state.passed, ch.id);
// 参考实现：本章至少跑过一次测试，或者已经通过，才能看。
function refGate(ch) {
  const open = passedCh(ch) || (state.tries[ch.id] ?? 0) > 0;
  $("project-ref").disabled = !open;
  $("project-ref").title = open ? "" : "先自己写，运行一次本章测试后才能看参考实现";
  $("ref-hint").textContent = open ? "" : "运行过一次测试后可看参考实现";
}
// 读题关：本章没标记「读完」之前，不显示编辑器。
function readGate(ch) {
  const ready = state.read[ch.id] || passedCh(ch) || Object.hasOwn(state.drafts, ch.id);
  $("read-gate").hidden = ready; $("editwrap").hidden = !ready;
  $("project-run").disabled = !ready; $("project-reset").disabled = !ready;
  $("read-gate-hint").textContent = "本章要守住：" + (ch.acceptance ?? []).join("；") + "。";
  if (ready) editor?.refresh();
}
function nav() {
  const count = db.chapters.filter(ch => Object.hasOwn(state.passed, ch.id)).length;
  $("project-progress").textContent = `已通过 ${count} / ${db.chapters.length} 章`;
  $("project-bar").max = db.chapters.length; $("project-bar").value = count;
  $("project-nav").replaceChildren();
  db.chapters.forEach((ch, i) => {
    const b = document.createElement("button"), n = document.createElement("span"), title = document.createElement("span"), f = document.createElement("small");
    b.className = "nav-item"; n.className = "nav-num"; n.textContent = Object.hasOwn(state.passed, ch.id) ? "✓" : String(i+1).padStart(2,"0");
    if (ch === current) b.setAttribute("aria-current", "step");
    title.textContent = ch.title; f.textContent = ch.file; title.append(f); b.append(n,title);
    b.onclick = () => { location.hash = ch.id; };
    $("project-nav").append(b);
  });
}
function status(s, output) { $("project-status").textContent = s; $("project-output").textContent = output; }
function show(ch) {
  if (!ch) return;
  stopWorker(); current = ch; state.last = ch.id; nav(); save();
  $("project-chapter").textContent = ch.title;
  $("project-filename").textContent = ch.file;
  $("project-mode").textContent = modes[ch.id] ?? defaultMode;
  $("project-goal").textContent = ch.goal;
  $("project-example").textContent = typeof ch.example === "string" ? ch.example : JSON.stringify(ch.example, null, 2);
  list("project-concepts", ch.concepts); list("project-acceptance", ch.acceptance);
  const bridge = $("project-bridge"); bridge.replaceChildren();
  (bridges[db.chapters.indexOf(ch)] ?? []).forEach(([id,title]) => {
    const node = document.createElement("a"); node.href = "./learn-from-zero/#" + id; node.target = "_blank"; node.rel = "noopener";
    node.textContent = title; bridge.append(node);
  });
  set(state.drafts[ch.id] ?? ch.starter);
  $("reference-wrap").hidden = true; $("reference-wrap").open = false;
  $("project-next").disabled = ch === db.chapters.at(-1);
  readGate(ch); refGate(ch);
  const needs = missing(ch);
  notice(needs.length ? "先完成前置章再测试这章：" + needs.map(c=>c.title).join("、") : "");
  status(Object.hasOwn(state.passed, ch.id) ? "已有通过版本" : "未运行", "完成 TODO 后，点「运行本章测试」。");
}
$("project-reset").onclick = () => { if (current && confirm("把本章草稿重置为起始代码？已通过的版本仍保留。")) { set(current.starter); remember(); } };
$("project-next").onclick = () => { const ch = db.chapters[db.chapters.indexOf(current)+1]; if (ch) location.hash = ch.id; };
$("read-done").onclick = () => { if (!current) return; state.read[current.id] = true; save(); readGate(current); editor?.focus(); };
$("intro-close").onclick = () => { state.introSeen = true; save(); $("project-intro").hidden = true; };
$("project-ref").onclick = () => { if ($("project-ref").disabled) return; $("project-reference").textContent = current.reference; const wrap = $("reference-wrap"); wrap.hidden = false; wrap.open = true; wrap.scrollIntoView({block:"nearest"}); };
$("project-run").onclick = () => {
  const ch = current, candidate = read(), needs = missing(ch);
  if (needs.length) { status("请先完成前置章", "本章会用到：" + needs.map(c=>c.file).join("、")); return; }
  if (candidate.length > 24000) { status("未运行","当前文件超过 24,000 字符。"); return; }
  stopWorker(); const token = serial;
  const files = Object.fromEntries([...before(ch).map(c => [c.file,state.passed[c.id]]),[ch.file,candidate]]);
  status("运行中","正在准备本章用例。首次加载 Python 环境可能需要一点时间。");
  const button = $("project-run"); button.disabled = true;
  let finished = false;
  const finish = data => {
    if (finished) return;
    finished = true; clearTimeout(timeout);
    if (token !== serial || current !== ch) return;
    stopWorker(); button.disabled = false;
    if (data.error) { status("未完成",data.error); return; }
    state.tries[ch.id] = (state.tries[ch.id] ?? 0) + 1; save(); refGate(ch);
    if (data.ok) {
      if (Object.hasOwn(state.passed, ch.id) && state.passed[ch.id] !== candidate) {
        const later = db.chapters.slice(db.chapters.indexOf(ch) + 1);
        let changed = false;
        for (const next of later) {
          if (Object.hasOwn(state.passed, next.id)) { delete state.passed[next.id]; changed = true; }
        }
        if (changed) notice("前置文件已更新，后面的草稿仍在，请重新运行后续章节。");
      }
      state.passed[ch.id] = candidate;
      nav(); save(); refGate(ch);
    }
    status(data.ok ? `通过 · ${data.total}/${data.total}` : `未通过 · ${Math.max(0, data.total-data.failed-data.skipped)}/${data.total}`, data.message);
  };
  const timeout = setTimeout(() => finish({error:"加载或执行超时，已停止本次运行。请检查网络，或检查代码中是否有无限循环。"}), 45000);
  try {
    worker = new Worker(new URL("./order-project-worker.mjs", import.meta.url), {type:"module"});
    worker.onmessage = e => finish(e.data);
    worker.onerror = () => finish({error:"无法加载浏览器测试运行器，可先下载项目并运行本地测试。"});
    worker.postMessage({files, checks:db.checks, test:ch.test});
  } catch (e) { finish({error:String(e)}); }
};
$("project-download").onclick = () => {
  const files = {...db.support, ...Object.fromEntries(db.chapters.map(ch => [ch.file,state.passed[ch.id] ?? state.drafts[ch.id] ?? ch.starter]))};
  const url = URL.createObjectURL(makeZip(files));
  const a = document.createElement("a"); a.href=url; a.download="order-service-project.zip"; a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1200);
};
function onHash() { const id=location.hash.slice(1); show(db.chapters.find(ch=>ch.id===id) ?? db.chapters[0]); }
try {
  const res = await fetch(document.querySelector('meta[name="project-data"]').content);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  db = await res.json();
  $("project-title").textContent = db.title; $("project-desc").textContent = db.description;
  $("project-download").disabled = false;
  $("project-intro").hidden = Boolean(state.introSeen);
  if (!location.hash && db.chapters.some(ch=>ch.id===state.last)) history.replaceState(null,"","#"+state.last);
  window.addEventListener("hashchange",onHash); onHash();
} catch (e) { notice("打开项目失败：" + e.message + "。请刷新后再试。"); }
