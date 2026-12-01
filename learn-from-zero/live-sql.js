// 教学扩展，对照《真实项目实验.py》。页面加载时只登记场景，不启动 SQLite。
const sqlCases = [
  { id: 'sql-success', title: '销售 · 下单、扣库存、记积分' },
  { id: 'sql-empty', title: '销售 · 库存不足' },
  { id: 'sql-fault', title: '销售 · 扣库存后模拟积分故障' },
  { id: 'sql-outbox-retry', title: '消息 · 回执丢失，再投一次' },
  { id: 'sql-outbox-ok', title: '消息 · 首次投递收到回执' },
  { id: 'sql-night-conflict', title: '酒店 · 跳过选房，第二晚撞房' },
  { id: 'sql-night-ok', title: '酒店 · 两晚均可写入' },
];

let sqlEnginePromise;

async function loadLabSqlEngine() {
  if (typeof initSqlJs !== 'function') throw new Error('未能加载本地 vendor/sqljs/sql-wasm.js');
  const url = new URL('vendor/sqljs/sql-wasm.wasm', window.location.href);
  const response = await fetch(url, { mode: 'same-origin' });
  if (!response.ok) throw new Error(`加载 ${url.pathname} 失败：HTTP ${response.status}`);
  return initSqlJs({ wasmBinary: new Uint8Array(await response.arrayBuffer()) });
}

// 每一步展示自上一步起实际执行的语句。查询的列名就是界面标签。
function createSqlTrace() {
  const steps = [];
  let statements = [];
  function connection(db, name = '') {
    return (sql, params) => {
      const comments = [];
      if (name) comments.push(name);
      if (params) comments.push(`绑定参数 ${JSON.stringify(params)}`);
      statements.push((comments.length ? `-- ${comments.join('；')}\n` : '') + sql);
      const result = db.exec(sql, params);
      if (!result.length) return;
      const [{ columns, values }] = result;
      // 本实验的每个读数查询都恰好返回一行。
      if (result.length !== 1 || values.length !== 1) throw new Error('实验读数应返回一行');
      return Object.fromEntries(columns.map((column, index) => [column, values[0][index]]));
    };
  }
  function step(stage, title, note, values) {
    steps.push({ stage, title, note, values, sql: statements.join('\n') });
    statements = [];
  }
  return { connection, step, steps };
}

function runSalesSql(trace, db, id) {
  const exec = trace.connection(db);
  const state = () => exec(`SELECT
  COALESCE((SELECT id FROM orders), '无') AS 订单号,
  (SELECT stock FROM inventory) AS 剩余库存,
  COALESCE((SELECT order_id FROM points), '无') AS 积分所属订单,
  COALESCE((SELECT amount FROM points), '无') AS 所记积分;`);
  exec(`CREATE TABLE inventory (stock INTEGER NOT NULL CHECK(stock >= 0));
CREATE TABLE orders (id INTEGER PRIMARY KEY);
CREATE TABLE points (order_id INTEGER PRIMARY KEY, amount INTEGER);`);
  exec('INSERT INTO inventory VALUES (?);', [id === 'sql-empty' ? 0 : 1]);
  trace.step('起点', '查看初始库存', '建表和备货已完成，下单事务还没开始。', state());

  exec('BEGIN;\nINSERT INTO orders VALUES (101);');
  trace.step('事务内', '暂写订单 101', '现在查询的是同一连接，能看到尚未提交的订单。', state());

  exec('UPDATE inventory SET stock = stock - 1 WHERE stock >= 1;');
  const affected = exec('SELECT changes() AS 扣库存行数;');
  trace.step('事务内', '检查实际扣了几行库存', '只有库存至少为 1 的记录才会被更新。', { ...affected, ...state() });
  if (!affected.扣库存行数 || id === 'sql-fault') {
    const note = affected.扣库存行数
      ? '在写积分前模拟业务故障。暂写的订单和库存扣减一同撤销。'
      : '库存更新了 0 行。业务代码撤销刚才暂写的订单。';
    exec('ROLLBACK;');
    trace.step('回滚后', '重查订单、库存和积分', note, state());
    return;
  }
  exec('INSERT INTO points VALUES (101, 10);');
  trace.step('事务内', '暂记 10 分', '订单、库存和积分现在仍属于同一笔未提交的事务。', state());
  exec('COMMIT;');
  trace.step('提交后', '重查订单、库存和积分', '本次内存实验中，三项改动已经一起提交。', state());
}

function runOutboxSql(trace, senderDb, receiverDb, retry) {
  const sender = trace.connection(senderDb, '发送库');
  const receiver = trace.connection(receiverDb, '接收库');
  const state = () => ({
    ...sender(`SELECT
  COALESCE((SELECT id FROM orders), '无') AS 订单号,
  COALESCE((SELECT sent FROM outbox), '无') AS 发送方已确认;`),
    ...receiver(`SELECT
  (SELECT COUNT(*) FROM receipts) AS 收件记录数,
  (SELECT points FROM wallet) AS 钱包积分;`),
  });
  sender(`CREATE TABLE orders (id INTEGER PRIMARY KEY);
CREATE TABLE outbox (event TEXT PRIMARY KEY, sent INTEGER);`);
  receiver(`CREATE TABLE receipts (event TEXT PRIMARY KEY);
CREATE TABLE wallet (points INTEGER);
INSERT INTO wallet VALUES (0);`);
  trace.step('起点', '打开两个独立的内存库', '发送方保存订单和待发消息；接收方保存收件记录和钱包。', state());

  sender(`BEGIN;
INSERT INTO orders VALUES (101);
INSERT INTO outbox VALUES ('E101', 0);
COMMIT;`);
  trace.step('发送库已提交', '订单和待发消息一起保存', '标记 0 表示发送方尚未收到确认。', state());

  const attempts = retry ? 2 : 1;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const { 待发事件: event } = sender('SELECT event AS 待发事件 FROM outbox WHERE sent = 0;');
    receiver('BEGIN;');
    receiver('INSERT OR IGNORE INTO receipts VALUES (?);', [event]);
    const changed = receiver('SELECT changes() AS 新增收件记录数;');
    if (changed.新增收件记录数) receiver('UPDATE wallet SET points = points + 10;');
    receiver('COMMIT;');
    trace.step('接收库已提交', `第 ${attempt} 次接收 ${event}`,
      changed.新增收件记录数 ? '新收件记录和加分一起提交。' : '事件编号已存在，插入被忽略，本次没有再加分。',
      { 投递事件: event, ...changed, ...state() });

    if (attempt < attempts) {
      trace.step('回执丢失', '发送方仍看到待发消息', '模拟回执在途中丢失。接收库已经提交，发送方稍后会重投。', state());
    } else {
      sender('BEGIN;');
      sender('UPDATE outbox SET sent = 1 WHERE event = ?;', [event]);
      sender('COMMIT;');
      trace.step('发送库已提交', '收到回执，标记为已确认', '发送方把标记改为 1；重查两个库，核对实际积分。', state());
    }
  }
}

function runNightSql(trace, db, conflict) {
  const exec = trace.connection(db);
  const state = () => exec(`SELECT
  COALESCE((SELECT id FROM bookings), '无') AS 新预订号,
  COALESCE((SELECT booking_id FROM nights WHERE day = '12-02' AND room = '101'), '空房') AS 首晚所属预订,
  COALESCE((SELECT booking_id FROM nights WHERE day = '12-03' AND room = '101'), '空房') AS 次晚所属预订;`);
  exec(`CREATE TABLE bookings (id INTEGER PRIMARY KEY);
CREATE TABLE nights (day TEXT, room TEXT, booking_id INTEGER, PRIMARY KEY (day, room));`);
  if (conflict) exec("INSERT INTO nights VALUES ('12-03', '101', 400);");
  trace.step('起点', '查看 101 房已有的房晚', '教学扩展：跳过原项目的选房预检，直接观察数据库的联合主键。', state());

  exec('BEGIN;\nINSERT INTO bookings VALUES (501);');
  trace.step('事务内', '暂写预订 501', '预订和接下来的两条房晚要一起提交。', state());
  exec("INSERT INTO nights VALUES ('12-02', '101', 501);");
  trace.step('事务内', '暂写 12-02 首晚', '本连接能查到首晚，事务还没提交。', state());
  try {
    exec("INSERT INTO nights VALUES ('12-03', '101', 501);");
  } catch (error) {
    if (!conflict || error.message !== 'UNIQUE constraint failed: nights.day, nights.room') throw error;
    trace.step('事务内', '12-03 次晚被主键拒绝', '这条插入失败；此前暂写的预订和首晚仍在当前事务内。', {
      数据库错误: error.message, ...state(),
    });
    exec('ROLLBACK;');
    trace.step('回滚后', '重查预订和两晚', '预订 501 和它的首晚都被撤销，原有房晚仍属于预订 400。', state());
    return;
  }
  trace.step('事务内', '暂写 12-03 次晚', '两晚现在都能查到，仍未提交。', state());
  exec('COMMIT;');
  trace.step('提交后', '重查预订和两晚', '预订 501 与两条房晚已一起提交。', state());
}

async function runSqlCase(id) {
  if (!sqlCases.some(item => item.id === id)) throw new Error(`未知 SQLite 场景：${id}`);
  if (!sqlEnginePromise) sqlEnginePromise = loadLabSqlEngine().catch(error=>{
    sqlEnginePromise=undefined;
    throw error;
  });
  const SQL = await sqlEnginePromise;
  const db = new SQL.Database();
  try {
    const trace = createSqlTrace();
    const version = trace.connection(db)('SELECT sqlite_version() AS 数据库版本;');
    if (version.数据库版本 !== '3.54.1') throw new Error(`SQLite 版本不符：${version.数据库版本}`);
    trace.step('引擎', '查询 SQLite 版本', '本次使用新建的内存库，前一次实验的数据不会带过来。', version);
    if (id.startsWith('sql-outbox-')) {
      const receiver = new SQL.Database();
      try {
        runOutboxSql(trace, db, receiver, id === 'sql-outbox-retry');
      } finally {
        receiver.close();
      }
    } else if (id.startsWith('sql-night-')) {
      runNightSql(trace, db, id === 'sql-night-conflict');
    } else {
      runSalesSql(trace, db, id);
    }
    return trace.steps;
  } finally {
    db.close();
  }
}
