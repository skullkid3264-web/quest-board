/**
 * わが家ボード の共有用ウェブアプリ（Google Apps Script）
 *
 * ふたりのスマホのデータを、このスプレッドシートの「data」シートに集めて同期する。
 * 1. 下の FAMILY_KEY を、ふたりで決めた合言葉に書き換える
 * 2. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」
 *    次のユーザーとして実行：自分 ／ アクセスできるユーザー：全員
 * 3. 出てきた URL と合言葉を、アプリの「設定」に入れる
 */
const FAMILY_KEY = 'ここに合言葉';

const SHEET = 'data';
const HEAD = ['id', 'kind', 'rev', 'updatedAt', 'deleted', 'by', '内容（見る用）', 'json'];

function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: '読み取れない送信です' }); }
  if (FAMILY_KEY === 'ここに合言葉') return out({ ok: false, error: 'GAS の FAMILY_KEY（合言葉）がまだ設定されていません' });
  if (String(req.key || '') !== FAMILY_KEY) return out({ ok: false, error: '合言葉がちがいます' });
  if (req.action === 'ping') return out({ ok: true });
  if (req.action === 'sync') return out(sync(req.since || 0, req.changes || []));
  return out({ ok: false, error: '知らない操作です' });
}

function doGet() {
  return out({ ok: true, app: 'family-board' });
}

function sync(since, changes) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const props = PropertiesService.getScriptProperties();
    let rev = Number(props.getProperty('rev') || 0);
    const last = sh.getLastRow();
    const rows = last > 1 ? sh.getRange(2, 1, last - 1, HEAD.length).getValues() : [];
    const index = {};
    rows.forEach(function (r, i) { index[r[0]] = i; });

    const appends = [];
    changes.forEach(function (it) {
      if (!it || !it.id || typeof it.id !== 'string') return;
      const at = Number(it.updatedAt || 0);
      const i = index[it.id];
      if (i != null && Number(rows[i][3]) >= at) return;   // シートの方が新しい（または同じ）
      rev++;
      const row = [it.id, it.kind || '', rev, at, it.deleted ? true : false, it.by || '', label_(it), JSON.stringify(it)];
      if (i != null) { rows[i] = row; sh.getRange(i + 2, 1, 1, HEAD.length).setValues([row]); }
      else { index[it.id] = rows.length; rows.push(row); appends.push(row); }
    });
    if (appends.length) sh.getRange(sh.getLastRow() + 1, 1, appends.length, HEAD.length).setValues(appends);
    props.setProperty('rev', String(rev));

    if (since > rev) since = 0;   // シートを作り直したときは全部送り直す
    const items = [];
    rows.forEach(function (r) {
      if (Number(r[2]) > since) {
        try { const it = JSON.parse(r[7]); it.updatedAt = Number(r[3]); items.push(it); } catch (err) {}
      }
    });
    return { ok: true, rev: rev, items: items };
  } finally {
    lock.releaseLock();
  }
}

function label_(it) {
  if (it.deleted) return '（削除）';
  switch (it.kind) {
    case 'event': return it.date + ' ' + (it.time || '終日') + ' ' + it.title;
    case 'meal': return it.date + ' ' + ({ b: '朝', l: '昼', d: '夜' }[it.slot] || '') + ' ' + it.dish;
    case 'done': return Utilities.formatDate(new Date(it.at), 'Asia/Tokyo', 'yyyy-MM-dd HH:mm') + ' ' + (it.name || '') + '（' + it.who + '）';
    case 'chore': return (it.emoji || '') + ' ' + it.name;
    case 'member': return it.id + ' ' + it.name;
    default: return '';
  }
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
