// WeBox Script 1.0 — 非凡资源（AppleCMS VOD 包装，免 VOD json 导入）
// 用法：WeBox → 设置 → 导入内容源 → 粘贴脚本（整段粘贴）→ 导入
WeBox.define({
  api: '1.0',
  id: 'ac.ffzy',
  name: '非凡资源',
  version: '1.0.0',
  allowHttp: true,
  list: async function (ctx, request) {
    return await fetchPage(ctx, request.cursor, '');
  },
  search: async function (ctx, request) {
    return await fetchPage(ctx, request.cursor, String(request.query || '').trim());
  },
  detail: async function (ctx, request) {
    var row = null;
    var tries = ['?ac=videolist&ids=', '?ac=detail&ids='];
    for (var t = 0; t < tries.length && !row; t++) {
      var obj = await getJSON(ctx, API + tries[t] + encodeURIComponent(request.id));
      if (obj && obj.list && obj.list.length) row = obj.list[0];
    }
    if (!row) throw new Error('接口未返回该影片');
    var title = clean(String(row.vod_name || request.id), 200);
    var froms = String(row.vod_play_from || '').split('$$$');
    var urls = String(row.vod_play_url || '').split('$$$');
    var groups = [];
    var total = 0;
    for (var i = 0; i < urls.length; i++) {
      var parts = String(urls[i] || '').split('#');
      var eps = [];
      var seen = {};
      for (var j = 0; j < parts.length; j++) {
        var seg = parts[j];
        if (!seg) continue;
        var k = seg.indexOf('$');
        var nm = clean(k >= 0 ? seg.slice(0, k) : ('第' + (j + 1) + '集'), 200);
        var u = (k >= 0 ? seg.slice(k + 1) : seg).trim();
        if (!/^https?:\/\//i.test(u) || u.length > 900) continue;
        var eid = 'u:' + encodeURIComponent(u);
        if (eid.length > 1000 || seen[eid]) continue;
        seen[eid] = 1;
        eps.push({ id: eid, name: nm || ('第' + (j + 1) + '集') });
      }
      if (!eps.length) continue;
      var gname = clean(String(froms[i] || ''), 60) || ('线路' + (i + 1));
      var gid = 'g' + i;
      groups.push({ id: gid, name: gname, episodes: eps });
      total += eps.length;
    }
    if (!groups.length) throw new Error('该影片没有可播放的剧集');
    var out = { id: request.id, title: title, kind: total <= 1 ? 'movie' : 'series', groups: groups };
    var pic = String(row.vod_pic || '').trim();
    if (/^https?:\/\//i.test(pic)) out.poster = pic;
    var desc = stripTags(String(row.vod_content || row.vod_blurb || ''));
    if (desc) out.summary = desc.slice(0, 4000);
    return out;
  },
  play: async function (ctx, request) {
    if (request.episodeId.indexOf('u:') !== 0) throw new Error('无效的选集');
    var u = decodeURIComponent(request.episodeId.slice(2));
    if (!/^https?:\/\//i.test(u)) throw new Error('播放地址无效');
    return { sources: [{ id: 'main', name: '默认线路', url: u,
      mime: /\.m3u8(\?|$)/i.test(u) ? 'application/x-mpegURL' : 'video/mp4' }] };
  }
});

var API = 'https://cj.ffzyapi.com/api.php/provide/vod/from/ffm3u8';

async function getJSON(ctx, u) {
  var res = await ctx.http.get(u, { responseType: 'text', timeoutMs: 15000 });
  if (res.status < 200 || res.status >= 300) return null;
  var body = String(res.data == null ? '' : res.data).replace(/^\uFEFF/, '').trim();
  if (!body) return null;
  try { return JSON.parse(body); } catch (e) { return null; }
}

function clean(s, max) {
  var t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  return t.length > max ? t.slice(0, max) : t;
}

function stripTags(s) {
  return clean(String(s || '').replace(/<[^>]*>/g, ' '), 4000);
}

function toCard(row) {
  if (!row || row.vod_id == null) return null;
  var id = String(row.vod_id);
  var title = clean(row.vod_name, 200) || ('未命名' + id);
  var kind = /动漫|连续|剧|综艺|番/.test(String(row.type_name || '')) ? 'series' : 'movie';
  var card = { id: id, title: title, kind: kind };
  var pic = String(row.vod_pic || '').trim();
  if (/^https?:\/\//i.test(pic)) card.poster = pic;
  var sub = clean(String(row.vod_remarks || '') + (row.vod_year ? ' · ' + row.vod_year : ''), 200);
  if (sub) card.subtitle = sub;
  return card;
}

async function fetchPage(ctx, cursor, keyword) {
  var page = cursor ? (parseInt(cursor, 10) || 1) : 1;
  if (page < 1) page = 1;
  var path = '?ac=videolist&pg=' + page + (keyword ? '&wd=' + encodeURIComponent(keyword) : '');
  var data = await getJSON(ctx, API + path);
  if (!data) {
    if (keyword) return { items: [], nextCursor: null };
    throw new Error('接口没有返回 JSON 数据');
  }
  var items = [];
  var rows = data.list || [];
  for (var i = 0; i < rows.length; i++) {
    var c = toCard(rows[i]);
    if (c) items.push(c);
  }
  var pc = parseInt(data.pagecount, 10) || page;
  return { items: items, nextCursor: page < pc ? String(page + 1) : null };
}
