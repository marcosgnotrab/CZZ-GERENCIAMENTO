/*
 * CZZ - Gestão · Gestão de Obras (Fase A — núcleo do cronograma)
 * App web estático, 100% no navegador: o arquivo importado nunca sai da máquina.
 * Formatos: MS Project XML, Primavera P6 XML e XER.
 * Fórmulas conforme spec da Fase A (14/12/2026):
 *  - % real: média dos % das atividades-folha ponderada pela duração;
 *  - % previsto: distribuição linear do baseline pelos dias úteis, mesma ponderação;
 *  - aderência = real / previsto; desvio = real - previsto (p.p.);
 *  - atrasada: folha não concluída com real < previsto ou fim > fim baseline;
 *  - prazo consumido: dias úteis decorridos / dias úteis totais do baseline;
 *  - sem linha de base: avisa e NÃO calcula previsto/aderência/atrasadas/prazo consumido.
 *  - data contratual (término): ao importar, é preenchida com a data final do
 *    projeto importado (ver defaultContractualDate); depois fica editável e
 *    nenhum recálculo a sobrescreve.
 */
'use strict';

/* ============================ Utilidades de data ============================ */

var DAY_MS = 86400000;

function toDay(d) { // Date -> Date à meia-noite UTC do mesmo dia
  if (!d) return null;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}
function addDays(d, n) { return new Date(d.getTime() + n * DAY_MS); }
function isWeekday(d) { var w = d.getUTCDay(); return w >= 1 && w <= 5; }

/* Dias úteis (seg–sex) de a até b, inclusive nas duas pontas. a,b: Date (dia). */
function countWeekdays(a, b) {
  a = toDay(a); b = toDay(b);
  if (!a || !b || b < a) return 0;
  var days = Math.round((b - a) / DAY_MS) + 1;
  var weeks = Math.floor(days / 7);
  var count = weeks * 5;
  var dow = a.getUTCDay();
  for (var i = weeks * 7; i < days; i++) {
    var d = (dow + i) % 7;
    if (d >= 1 && d <= 5) count++;
  }
  return count;
}

/* Soma n dias úteis a uma data (n pode ser fracionário: arredonda para cima). */
function addWorkingDays(date, n) {
  var d = toDay(date);
  var remaining = Math.ceil(n);
  while (remaining > 0) {
    d = addDays(d, 1);
    if (isWeekday(d)) remaining--;
  }
  return d;
}

/* "2027-01-18T08:00:00", "2027-01-18 08:00", "2027-01-18" -> Date (UTC) ou null */
function parseDateLoose(s) {
  if (!s) return null;
  s = String(s).trim();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
  }
  var d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function fmtDate(d) {
  if (!d) return '—';
  var dd = String(d.getUTCDate()).padStart(2, '0');
  var mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return dd + '/' + mm + '/' + d.getUTCFullYear();
}
function fmtPct(v, dec) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  return v.toFixed(dec === undefined ? 1 : dec).replace('.', ',') + '%';
}
function fmtPP(v) {
  if (v === null || v === undefined || isNaN(v)) return '—';
  var s = v.toFixed(1).replace('.', ',');
  return (v > 0 ? '+' : '') + s + ' p.p.';
}
function esc(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/* Duração ISO 8601 do MS Project ("PT80H", "PT7H30M", "P2D") -> horas */
function parseIsoDurationH(s) {
  if (!s) return 0;
  var m = String(s).trim().match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m) return 0;
  return (parseFloat(m[1] || 0) * 8) + parseFloat(m[2] || 0) +
         parseFloat(m[3] || 0) / 60 + parseFloat(m[4] || 0) / 3600;
}

/* ============================ Parser XML mínimo ============================
 * Sem dependências (o mesmo código roda no navegador e no Node, para o
 * teste executar exatamente o parser de produção). Suporta prólogo,
 * comentários, CDATA, atributos, entidades e namespaces (casa por nome local).
 */
function decodeEntities(s) {
  if (s.indexOf('&') === -1) return s;
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, function (all, ent) {
    if (ent[0] === '#') {
      var code = (ent[1] === 'x' || ent[1] === 'X')
        ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return isNaN(code) ? all : String.fromCodePoint(code);
    }
    switch (ent) {
      case 'amp': return '&'; case 'lt': return '<'; case 'gt': return '>';
      case 'quot': return '"'; case 'apos': return "'";
      default: return all;
    }
  });
}

function parseXML(text) {
  var pos = 0, len = text.length;
  var stack = [];
  var root = null;
  function localName(tag) {
    var i = tag.indexOf(':');
    return i === -1 ? tag : tag.slice(i + 1);
  }
  while (pos < len) {
    var lt = text.indexOf('<', pos);
    if (lt === -1) lt = len;
    if (lt > pos && stack.length) {
      var chunk = text.slice(pos, lt);
      if (chunk.trim() !== '') stack[stack.length - 1].text += decodeEntities(chunk);
    }
    if (lt >= len) break;
    if (text.startsWith('<!--', lt)) {
      var endC = text.indexOf('-->', lt + 4);
      pos = endC === -1 ? len : endC + 3;
    } else if (text.startsWith('<![CDATA[', lt)) {
      var endD = text.indexOf(']]>', lt + 9);
      if (stack.length) stack[stack.length - 1].text += text.slice(lt + 9, endD === -1 ? len : endD);
      pos = endD === -1 ? len : endD + 3;
    } else if (text.startsWith('<?', lt)) {
      var endP = text.indexOf('?>', lt + 2);
      pos = endP === -1 ? len : endP + 2;
    } else if (text.startsWith('<!', lt)) {
      var endB = text.indexOf('>', lt + 2);
      pos = endB === -1 ? len : endB + 1;
    } else if (text.startsWith('</', lt)) {
      var endE = text.indexOf('>', lt + 2);
      if (endE === -1) break;
      stack.pop();
      pos = endE + 1;
    } else {
      // tag de abertura: acha o '>' respeitando aspas de atributos
      var i = lt + 1, quote = null;
      while (i < len) {
        var c = text[i];
        if (quote) { if (c === quote) quote = null; }
        else if (c === '"' || c === "'") quote = c;
        else if (c === '>') break;
        i++;
      }
      if (i >= len) break;
      var inside = text.slice(lt + 1, i);
      var selfClosing = /\/\s*$/.test(inside);
      if (selfClosing) inside = inside.replace(/\/\s*$/, '');
      var sp = inside.search(/[\s]/);
      var tag = (sp === -1 ? inside : inside.slice(0, sp)).trim();
      var attrs = {};
      if (sp !== -1) {
        var attrRe = /([^\s=\/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, am;
        var rest = inside.slice(sp);
        while ((am = attrRe.exec(rest)) !== null) {
          attrs[am[1]] = decodeEntities(am[2] !== undefined ? am[2] : am[3]);
        }
      }
      var node = { tag: tag, local: localName(tag), attrs: attrs, children: [], text: '' };
      if (stack.length) stack[stack.length - 1].children.push(node);
      else if (!root) root = node;
      if (!selfClosing) stack.push(node);
      pos = i + 1;
    }
  }
  return root;
}

function xmlChildren(node, local) {
  if (!node) return [];
  return node.children.filter(function (c) { return c.local === local; });
}
function xmlChild(node, local) {
  var cs = xmlChildren(node, local);
  return cs.length ? cs[0] : null;
}
function xmlText(node, local) {
  var c = xmlChild(node, local);
  return c ? c.text.trim() : null;
}
function xmlFindAll(node, local, out) {
  out = out || [];
  if (!node) return out;
  for (var i = 0; i < node.children.length; i++) {
    var c = node.children[i];
    if (c.local === local) out.push(c);
    xmlFindAll(c, local, out);
  }
  return out;
}
function numOr(v, fallback) {
  var n = parseFloat(v);
  return isNaN(n) ? (fallback || 0) : n;
}

/* ============================ Modelo interno ============================
 * project: { format, fileName, name, statusDate, projectFinish, activities: [], warnings: [] }
 *   projectFinish: término da tarefa-raiz/projeto, quando o formato a expõe
 *   (MS Project: tarefa de nível 0); null nos demais formatos.
 * activity: { uid, code, name, level, isMilestone, start, finish,
 *             baselineStart, baselineFinish, actualStart, actualFinish,
 *             durationH, percent (0–100), predecessors: [uid],
 *             parentUid, children: [uid], isSummary, isLeaf, groupKey, groupName }
 */

function finalizeHierarchy(activities) {
  // Pais/filhos pela ordem do documento + nível (outline)
  var byUid = {};
  activities.forEach(function (a) { byUid[a.uid] = a; a.children = []; a.parentUid = null; });
  var stack = [];
  activities.forEach(function (a) {
    while (stack.length && stack[stack.length - 1].level >= a.level) stack.pop();
    if (stack.length) {
      a.parentUid = stack[stack.length - 1].uid;
      stack[stack.length - 1].children.push(a.uid);
    }
    stack.push(a);
  });
  activities.forEach(function (a) {
    a.isSummary = a.children.length > 0;
    a.isLeaf = !a.isSummary;
    // sucessoras
    a.successors = [];
  });
  activities.forEach(function (a) {
    (a.predecessors || []).forEach(function (p) {
      if (byUid[p]) byUid[p].successors.push(a.uid);
    });
  });
  // Frente (grupo nível 1): ancestral de nível 1 que é resumo; folha de nível 1
  // sem filhos cai em "Sem grupo no nível 1" (comportamento observado na KSP).
  activities.forEach(function (a) {
    if (!a.isLeaf) return;
    var cur = a, group = null;
    while (cur) {
      if (cur.level === 1 && cur.isSummary) { group = cur; break; }
      cur = cur.parentUid ? byUid[cur.parentUid] : null;
    }
    if (group) { a.groupKey = 'g:' + group.uid; a.groupName = group.name; a.groupCode = group.code; }
    else { a.groupKey = 'g:sem-grupo'; a.groupName = 'Sem grupo no nível 1'; a.groupCode = ''; }
  });
  return byUid;
}

/* ------------------------- MS Project XML ------------------------- */
function parseMSProjectXML(text, fileName) {
  var root = parseXML(text);
  if (!root || root.local !== 'Project') throw new Error('XML não reconhecido como MS Project.');
  var warnings = [];
  var name = xmlText(root, 'Name') || xmlText(root, 'Title') || 'Projeto sem nome';
  var statusDate = parseDateLoose(xmlText(root, 'StatusDate')) ||
                   parseDateLoose(xmlText(root, 'CurrentDate'));
  var projectFinish = null;
  var tasksNode = xmlChild(root, 'Tasks');
  var taskNodes = tasksNode ? xmlChildren(tasksNode, 'Task') : xmlFindAll(root, 'Task');
  var activities = [];
  taskNodes.forEach(function (t) {
    if (xmlText(t, 'IsNull') === '1') return;
    var level = parseInt(xmlText(t, 'OutlineLevel') || '1', 10);
    var uid = xmlText(t, 'UID');
    if (uid === null || uid === '') uid = 'id-' + (xmlText(t, 'ID') || activities.length);
    if (level === 0) { // resumo do projeto: não entra como atividade
      if (!name || name === 'Projeto sem nome') name = xmlText(t, 'Name') || name;
      // Término da tarefa-raiz = data final do projeto (pré-preenche a contratual)
      if (!projectFinish) projectFinish = parseDateLoose(xmlText(t, 'Finish'));
      return;
    }
    var baselines = xmlChildren(t, 'Baseline');
    var bl = null;
    baselines.forEach(function (b) { if (xmlText(b, 'Number') === '0') bl = b; });
    if (!bl && baselines.length) bl = baselines[0];
    var preds = xmlChildren(t, 'PredecessorLink').map(function (p) {
      return xmlText(p, 'PredecessorUID');
    }).filter(Boolean);
    activities.push({
      uid: String(uid),
      code: xmlText(t, 'WBS') || '',
      name: xmlText(t, 'Name') || '(sem nome)',
      level: isNaN(level) ? 1 : level,
      isMilestone: xmlText(t, 'Milestone') === '1',
      start: parseDateLoose(xmlText(t, 'Start')),
      finish: parseDateLoose(xmlText(t, 'Finish')),
      baselineStart: bl ? parseDateLoose(xmlText(bl, 'Start')) : null,
      baselineFinish: bl ? parseDateLoose(xmlText(bl, 'Finish')) : null,
      actualStart: parseDateLoose(xmlText(t, 'ActualStart')),
      actualFinish: parseDateLoose(xmlText(t, 'ActualFinish')),
      durationH: parseIsoDurationH(xmlText(t, 'Duration')),
      percent: clamp(numOr(xmlText(t, 'PercentComplete')), 0, 100),
      predecessors: preds.map(String)
    });
  });
  if (!activities.length) throw new Error('Nenhuma atividade encontrada no arquivo MS Project.');
  finalizeHierarchy(activities);
  return { format: 'msproject', formatLabel: 'MS Project XML', fileName: fileName,
           name: name, statusDate: statusDate, projectFinish: projectFinish,
           activities: activities, warnings: warnings };
}

/* ------------------------- Primavera P6 XML ------------------------- */
function parseP6XML(text, fileName) {
  var root = parseXML(text);
  if (!root) throw new Error('XML inválido.');
  var warnings = [];
  var projectNode = xmlFindAll(root, 'Project')[0] || root;
  var name = xmlText(projectNode, 'Name') || xmlText(projectNode, 'Id') || 'Projeto P6';
  var statusDate = parseDateLoose(xmlText(projectNode, 'DataDate'));

  // Árvore de WBS
  var wbsNodes = xmlFindAll(root, 'WBS');
  var wbsById = {};
  wbsNodes.forEach(function (w) {
    var id = xmlText(w, 'ObjectId');
    if (!id) return;
    wbsById[id] = {
      id: id,
      code: xmlText(w, 'Code') || '',
      name: xmlText(w, 'Name') || '',
      parent: xmlText(w, 'ParentObjectId') || null
    };
  });
  function wbsDepth(id, seen) {
    seen = seen || {};
    var w = wbsById[id];
    if (!w || !w.parent || !wbsById[w.parent] || seen[id]) return 0;
    seen[id] = true;
    return 1 + wbsDepth(w.parent, seen);
  }
  function wbsPath(id) {
    var parts = [], seen = {}, cur = wbsById[id];
    while (cur && !seen[cur.id]) {
      seen[cur.id] = true;
      if (cur.code) parts.unshift(cur.code);
      cur = cur.parent ? wbsById[cur.parent] : null;
    }
    return parts.join('.');
  }
  var wbsIds = Object.keys(wbsById);
  var roots = wbsIds.filter(function (id) {
    var p = wbsById[id].parent;
    return !p || !wbsById[p];
  });
  // Se há um único WBS raiz (o próprio projeto), ele não vira linha: filhos sobem um nível.
  var skipRoot = (roots.length === 1 && wbsIds.length > 1) ? roots[0] : null;

  var activities = [];
  // Linhas-resumo da WBS (para a árvore da aba Cronograma)
  wbsIds.forEach(function (id) {
    if (id === skipRoot) return;
    var depth = wbsDepth(id) + (skipRoot ? 0 : 1);
    if (skipRoot && wbsById[id].parent === skipRoot) depth = 1;
    activities.push({
      uid: 'wbs:' + id, code: wbsPath(id), name: wbsById[id].name || wbsById[id].code,
      level: Math.max(1, depth), isMilestone: false,
      start: null, finish: null, baselineStart: null, baselineFinish: null,
      actualStart: null, actualFinish: null, durationH: 0, percent: 0,
      predecessors: [], synthetic: true, sortKey: 'w' + id
    });
  });

  var actNodes = xmlFindAll(root, 'Activity');
  if (!actNodes.length) throw new Error('Nenhuma atividade (Activity) encontrada no XML do P6.');
  var actByObjectId = {};
  actNodes.forEach(function (a) {
    var oid = xmlText(a, 'ObjectId') || xmlText(a, 'Id');
    var type = (xmlText(a, 'Type') || '');
    var wbsId = xmlText(a, 'WBSObjectId');
    var depth = wbsId && wbsById[wbsId] ? wbsDepth(wbsId) + (skipRoot ? 1 : 2) : 1;
    if (skipRoot && wbsId === skipRoot) depth = 1;
    var act = {
      uid: String(oid),
      code: xmlText(a, 'Id') || '',
      name: xmlText(a, 'Name') || '(sem nome)',
      level: Math.max(1, depth),
      isMilestone: /milestone/i.test(type),
      start: parseDateLoose(xmlText(a, 'StartDate')),
      finish: parseDateLoose(xmlText(a, 'FinishDate')),
      // No P6, Planned* são as datas planejadas (referência de baseline quando
      // há baseline atribuída); ver limites no README.
      baselineStart: parseDateLoose(xmlText(a, 'PlannedStartDate')),
      baselineFinish: parseDateLoose(xmlText(a, 'PlannedFinishDate')),
      actualStart: parseDateLoose(xmlText(a, 'ActualStartDate')),
      actualFinish: parseDateLoose(xmlText(a, 'ActualFinishDate')),
      durationH: numOr(xmlText(a, 'PlannedDuration')),
      percent: clamp(numOr(xmlText(a, 'PercentComplete')), 0, 100),
      predecessors: [],
      wbsId: wbsId || null
    };
    if (!act.start) act.start = act.baselineStart;
    if (!act.finish) act.finish = act.baselineFinish;
    actByObjectId[act.uid] = act;
    activities.push(act);
  });
  // Relações (predecessoras)
  xmlFindAll(root, 'Relationship').forEach(function (r) {
    var pred = xmlText(r, 'PredecessorActivityObjectId');
    var succ = xmlText(r, 'SuccessorActivityObjectId');
    if (pred && succ && actByObjectId[succ]) actByObjectId[succ].predecessors.push(String(pred));
  });
  // Ordena: WBS e atividades intercaladas pela hierarquia (DFS simples por código)
  activities.sort(function (x, y) {
    var kx = (x.synthetic ? x.code : (wbsPath(x.wbsId) || '') + '.' + x.code);
    var ky = (y.synthetic ? y.code : (wbsPath(y.wbsId) || '') + '.' + y.code);
    return kx < ky ? -1 : kx > ky ? 1 : 0;
  });
  finalizeHierarchy(activities);
  if (!wbsIds.length) warnings.push('XML do P6 sem estrutura WBS: atividades listadas sem agrupamento por frente.');
  return { format: 'p6xml', formatLabel: 'Primavera P6 XML', fileName: fileName,
           name: name, statusDate: statusDate, projectFinish: null,
           activities: activities, warnings: warnings };
}

/* ------------------------- Primavera XER ------------------------- */
function parseXER(text, fileName) {
  var warnings = [];
  var tables = {};
  var current = null, fields = null;
  text.split(/\r\n|\r|\n/).forEach(function (line) {
    if (!line) return;
    var parts = line.split('\t');
    var tag = parts[0];
    if (tag === '%T') { current = parts[1]; tables[current] = tables[current] || []; fields = null; }
    else if (tag === '%F') { fields = parts.slice(1); }
    else if (tag === '%R' && current && fields) {
      var row = {};
      fields.forEach(function (f, i) { row[f] = parts[i + 1] !== undefined ? parts[i + 1] : ''; });
      tables[current].push(row);
    }
  });
  if (!tables.TASK || !tables.TASK.length) {
    throw new Error('Arquivo XER sem tabela TASK (atividades). Verifique se é um XER de projeto do Primavera P6.');
  }
  var projects = tables.PROJECT || [];
  var mainProj = null;
  projects.forEach(function (p) { if (!mainProj && p.base_proj_id) mainProj = p; });
  if (!mainProj) mainProj = projects[0] || null;
  var mainProjId = mainProj ? mainProj.proj_id : null;
  var baselineProjId = mainProj && mainProj.base_proj_id ? mainProj.base_proj_id : null;
  if (projects.length > 1 && !baselineProjId) {
    warnings.push('XER com ' + projects.length + ' projetos: usando o primeiro (' +
      (mainProj ? mainProj.proj_short_name : '?') + ').');
  }
  var name = mainProj ? (mainProj.proj_short_name || 'Projeto P6') : 'Projeto P6';
  var statusDate = mainProj ? parseDateLoose(mainProj.last_recalc_date) : null;

  // Baseline: tarefas do projeto-base, casadas pelo task_code
  var baselineByCode = {};
  if (baselineProjId) {
    tables.TASK.forEach(function (t) {
      if (t.proj_id === baselineProjId) baselineByCode[t.task_code] = t;
    });
  }
  // WBS
  var wbsRows = (tables.PROJWBS || []).filter(function (w) {
    return !mainProjId || w.proj_id === mainProjId;
  });
  var wbsById = {};
  wbsRows.forEach(function (w) {
    wbsById[w.wbs_id] = {
      id: w.wbs_id, code: w.wbs_short_name || '', name: w.wbs_name || '',
      parent: w.parent_wbs_id || null, isProjectNode: w.proj_node_flag === 'Y'
    };
  });
  function wbsDepth(id, seen) {
    seen = seen || {};
    var w = wbsById[id];
    if (!w || !w.parent || !wbsById[w.parent] || seen[id]) return 0;
    seen[id] = true;
    return 1 + wbsDepth(w.parent, seen);
  }
  function wbsPath(id) {
    var parts = [], seen = {}, cur = wbsById[id];
    while (cur && !seen[cur.id]) {
      seen[cur.id] = true;
      if (!cur.isProjectNode && cur.code) parts.unshift(cur.code);
      cur = cur.parent ? wbsById[cur.parent] : null;
    }
    return parts.join('.');
  }
  var activities = [];
  Object.keys(wbsById).forEach(function (id) {
    var w = wbsById[id];
    if (w.isProjectNode) return;
    activities.push({
      uid: 'wbs:' + id, code: wbsPath(id), name: w.name || w.code,
      level: Math.max(1, wbsDepth(id)), isMilestone: false,
      start: null, finish: null, baselineStart: null, baselineFinish: null,
      actualStart: null, actualFinish: null, durationH: 0, percent: 0,
      predecessors: [], synthetic: true
    });
  });
  var missingPct = 0;
  tables.TASK.forEach(function (t) {
    if (mainProjId && t.proj_id !== mainProjId) return;
    var pctRaw = (t.phys_complete_pct !== undefined && t.phys_complete_pct !== '')
      ? t.phys_complete_pct : t.complete_pct;
    if (pctRaw === undefined || pctRaw === '') missingPct++;
    var bl = baselineByCode[t.task_code];
    activities.push({
      uid: String(t.task_id),
      code: t.task_code || '',
      name: t.task_name || '(sem nome)',
      level: t.wbs_id && wbsById[t.wbs_id] ? Math.max(1, wbsDepth(t.wbs_id) + 1) : 1,
      isMilestone: /TT_(Fin|Start)?Mile/.test(t.task_type || ''),
      start: parseDateLoose(t.target_start_date),
      finish: parseDateLoose(t.target_end_date),
      baselineStart: bl ? parseDateLoose(bl.target_start_date) : null,
      baselineFinish: bl ? parseDateLoose(bl.target_end_date) : null,
      actualStart: parseDateLoose(t.act_start_date),
      actualFinish: parseDateLoose(t.act_end_date),
      durationH: numOr(t.target_drtn_hr_cnt),
      percent: clamp(numOr(pctRaw), 0, 100),
      predecessors: [],
      wbsId: t.wbs_id || null
    });
  });
  var actById = {};
  activities.forEach(function (a) { actById[a.uid] = a; });
  (tables.TASKPRED || []).forEach(function (r) {
    if (actById[r.task_id] && actById[r.pred_task_id]) {
      actById[r.task_id].predecessors.push(String(r.pred_task_id));
    }
  });
  activities.sort(function (x, y) {
    var kx = x.synthetic ? x.code : ((wbsPath(x.wbsId) || '') + '.' + x.code);
    var ky = y.synthetic ? y.code : ((wbsPath(y.wbsId) || '') + '.' + y.code);
    return kx < ky ? -1 : kx > ky ? 1 : 0;
  });
  finalizeHierarchy(activities);
  if (missingPct) warnings.push(missingPct + ' atividade(s) sem percentual de avanço no XER (considerado 0%).');
  if (!baselineProjId) warnings.push('XER sem projeto de baseline associado: previsto/atrasadas não serão calculados.');
  return { format: 'xer', formatLabel: 'Primavera P6 XER', fileName: fileName,
           name: name, statusDate: statusDate, projectFinish: null,
           activities: activities, warnings: warnings };
}

/* Detecção de formato e entrada única de parsing */
function parseScheduleFile(text, fileName) {
  var head = text.slice(0, 4000);
  var lowerName = (fileName || '').toLowerCase();
  if (/^\s*ERMHDR/.test(head) || lowerName.endsWith('.xer')) return parseXER(text, fileName);
  if (/<Project[\s>]/.test(head) && /microsoft\.com\/project/i.test(head)) {
    return parseMSProjectXML(text, fileName);
  }
  if (/APIBusinessObjects/.test(head) || /<Activity[\s>]/.test(text.slice(0, 200000))) {
    return parseP6XML(text, fileName);
  }
  if (lowerName.endsWith('.xml')) {
    // Última tentativa: tenta MS Project e, se falhar, P6
    try { return parseMSProjectXML(text, fileName); }
    catch (e) { return parseP6XML(text, fileName); }
  }
  throw new Error('Formato não reconhecido. Envie um XML do MS Project, XML do Primavera P6 ou XER do P6.');
}

/* Arquivos .mpp (MS Project nativo) ainda não têm parser no navegador.
 * Em vez do erro genérico, o app orienta a salvar como XML no Project —
 * a conversão preserva tarefas, predecessoras e a linha de base. */
var MPP_MESSAGE = 'Arquivos .mpp (MS Project nativo) ainda não são lidos direto aqui. ' +
  'No Microsoft Project, use Arquivo → Salvar como → XML (*.xml) e importe o XML — ' +
  'a conversão preserva tarefas, predecessoras e a linha de base. ' +
  'Se preferir, a Alia converte o .mpp para você.';

function mppGuidanceFor(fileName) {
  return /\.mpp$/i.test(fileName || '') ? MPP_MESSAGE : null;
}

/* Data contratual (término) padrão ao importar: a data final do projeto
 * importado, nesta ordem —
 *   1. término da tarefa-raiz/projeto, quando o formato a expõe
 *      (MS Project: tarefa de nível 0);
 *   2. maior término da linha de base, quando houver baseline;
 *   3. maior término planejado das atividades.
 * O valor só pré-preenche o campo na importação: o campo continua editável
 * e nenhum recálculo (ex.: troca da data de status) o sobrescreve. */
function defaultContractualDate(model) {
  if (!model) return null;
  if (model.projectFinish) return toDay(model.projectFinish);
  var baselineMax = null, plannedMax = null;
  (model.activities || []).forEach(function (a) {
    if (a.baselineFinish && (!baselineMax || a.baselineFinish > baselineMax)) {
      baselineMax = a.baselineFinish;
    }
    if (a.finish && (!plannedMax || a.finish > plannedMax)) plannedMax = a.finish;
  });
  return toDay(baselineMax || plannedMax);
}

/* ============================ Cálculos (spec Fase A) ============================ */

/* % previsto de uma atividade na data, pela baseline, linear em dias úteis.
 * Retorna fração 0–1, ou null sem baseline. */
function plannedFractionAt(act, date) {
  if (!act.baselineStart || !act.baselineFinish || !date) return null;
  var bs = toDay(act.baselineStart), bf = toDay(act.baselineFinish), d = toDay(date);
  if (d < bs) return 0;
  if (act.isMilestone || act.durationH === 0) return d >= bs ? 1 : 0;
  var total = countWeekdays(bs, bf);
  if (total === 0) return d >= bs ? 1 : 0;
  var elapsed = countWeekdays(bs, d > bf ? bf : d);
  return clamp(elapsed / total, 0, 1);
}

/* Fração do % realizado já apropriada até a data t (para a Curva S):
 * o avanço atual da atividade é distribuído linearmente, em dias úteis,
 * do início até o menor entre término e data de status — de modo que na
 * data de status o realizado acumulado fecha com o % real do painel. */
function realizedFractionAt(act, t, statusDate) {
  if (!act.percent || !act.start) return 0;
  var start = toDay(act.start);
  var end = act.finish ? toDay(act.finish) : start;
  var status = toDay(statusDate);
  var windowEnd = end < status ? end : status;
  if (toDay(t) < start) return 0;
  if (windowEnd <= start) return 1; // marco ou janela degenerada: apropria no início
  var total = countWeekdays(start, windowEnd);
  if (total === 0) return 1;
  var upto = toDay(t) > windowEnd ? windowEnd : toDay(t);
  return clamp(countWeekdays(start, upto) / total, 0, 1);
}

function weightedPct(leaves, valueFn) {
  var num = 0, den = 0;
  leaves.forEach(function (a) {
    var v = valueFn(a);
    if (v === null || v === undefined) return;
    num += a.durationH * v;
    den += a.durationH;
  });
  return den > 0 ? num / den : null;
}

function computeMetrics(model, opts) {
  opts = opts || {};
  var statusDate = opts.statusDate || model.statusDate || new Date();
  var contractualDate = opts.contractualDate || null;
  var acts = model.activities;
  var byUid = {};
  acts.forEach(function (a) { byUid[a.uid] = a; });
  var leaves = acts.filter(function (a) { return a.isLeaf && !a.isMilestone; });
  var milestones = acts.filter(function (a) { return a.isLeaf && a.isMilestone; });
  var calcLeaves = leaves; // ponderação: folhas sem marco (spec)
  var totalDurationH = calcLeaves.reduce(function (s, a) { return s + a.durationH; }, 0);

  var withBaseline = calcLeaves.filter(function (a) { return a.baselineStart && a.baselineFinish; });
  var hasBaseline = calcLeaves.length > 0 && withBaseline.length === calcLeaves.length;
  var partialBaseline = withBaseline.length > 0 && !hasBaseline;

  var realPct = weightedPct(calcLeaves, function (a) { return a.percent; });
  var plannedPct = hasBaseline || partialBaseline
    ? weightedPct(withBaseline, function (a) { return plannedFractionAt(a, statusDate) * 100; })
    : null;
  var adherence = (plannedPct && plannedPct > 0 && realPct !== null)
    ? (realPct / plannedPct) * 100 : null;
  var deviationPP = (plannedPct !== null && realPct !== null) ? realPct - plannedPct : null;

  function maxDate(list, field) {
    var m = null;
    list.forEach(function (a) { if (a[field] && (!m || a[field] > m)) m = a[field]; });
    return m;
  }
  function minDate(list, field) {
    var m = null;
    list.forEach(function (a) { if (a[field] && (!m || a[field] < m)) m = a[field]; });
    return m;
  }
  var entregaPrevista = maxDate(acts.filter(function (a) { return a.isLeaf; }), 'finish');
  // Período do baseline do projeto inclui o marco de entrega
  var baselineActs = calcLeaves.concat(milestones)
    .filter(function (a) { return a.baselineStart && a.baselineFinish; });
  var entregaBaseline = baselineActs.length ? maxDate(baselineActs, 'baselineFinish') : null;
  var inicioBaseline = baselineActs.length ? minDate(baselineActs, 'baselineStart') : null;
  var inicioProjeto = minDate(acts.filter(function (a) { return a.isLeaf; }), 'start');

  // Prazo consumido (dias úteis) — só com baseline ou data contratual
  var prazoConsumido = null;
  if (inicioBaseline && entregaBaseline) {
    var tot = countWeekdays(inicioBaseline, entregaBaseline);
    var ela = countWeekdays(inicioBaseline, statusDate);
    if (tot > 0) prazoConsumido = { pct: clamp(ela / tot, 0, 1) * 100, elapsedWD: Math.min(ela, tot), totalWD: tot };
  } else if (contractualDate && inicioProjeto) {
    var tot2 = countWeekdays(inicioProjeto, contractualDate);
    var ela2 = countWeekdays(inicioProjeto, statusDate);
    if (tot2 > 0) prazoConsumido = { pct: clamp(ela2 / tot2, 0, 1) * 100, elapsedWD: Math.min(ela2, tot2), totalWD: tot2 };
  }

  // Tendência de entrega: aderência sobre o prazo restante do baseline
  var tendenciaDate = null;
  if (hasBaseline && adherence && adherence > 0 && inicioBaseline && entregaBaseline) {
    var totalWD = countWeekdays(inicioBaseline, entregaBaseline);
    var elapsedWD = Math.min(countWeekdays(inicioBaseline, statusDate), totalWD);
    var remainingWD = Math.max(0, totalWD - elapsedWD);
    tendenciaDate = addWorkingDays(statusDate, remainingWD / (adherence / 100));
  }

  // Status por atividade
  var perActivity = {};
  var counts = { finalizadas: 0, emExecucao: 0, atrasadas: 0, futuras: 0, marcos: milestones.length };
  calcLeaves.forEach(function (a) {
    var planned = (hasBaseline || partialBaseline) && a.baselineStart
      ? plannedFractionAt(a, statusDate) * 100 : null;
    var late = false;
    if (planned !== null && a.percent < 100) {
      if (a.percent < planned - 0.01) late = true;
      if (a.finish && a.baselineFinish && toDay(a.finish) > toDay(a.baselineFinish)) late = true;
    }
    var status;
    if (a.percent >= 100) { status = 'finalizada'; counts.finalizadas++; }
    else if (a.percent > 0 || a.actualStart) { status = 'em-execucao'; counts.emExecucao++; }
    else { status = 'futura'; counts.futuras++; }
    if (late) counts.atrasadas++;
    perActivity[a.uid] = {
      plannedPct: planned,
      deviationPP: planned !== null ? a.percent - planned : null,
      status: status, late: late
    };
  });
  milestones.forEach(function (a) {
    var planned = (hasBaseline || partialBaseline) && a.baselineStart
      ? plannedFractionAt(a, statusDate) * 100 : null;
    var late = planned !== null && a.percent < 100 && a.percent < planned - 0.01;
    perActivity[a.uid] = {
      plannedPct: planned,
      deviationPP: planned !== null ? a.percent - planned : null,
      status: a.percent >= 100 ? 'finalizada' : 'marco', late: late
    };
  });
  // Roll-up dos resumos (para exibição na tabela)
  acts.filter(function (a) { return a.isSummary; }).forEach(function (s) {
    var desc = [];
    (function walk(uid) {
      byUid[uid].children.forEach(function (c) {
        if (byUid[c].isLeaf && !byUid[c].isMilestone) desc.push(byUid[c]);
        walk(c);
      });
    })(s.uid);
    var real = weightedPct(desc, function (a) { return a.percent; });
    var planned = (hasBaseline || partialBaseline)
      ? weightedPct(desc.filter(function (a) { return a.baselineStart; }),
          function (a) { return plannedFractionAt(a, statusDate) * 100; })
      : null;
    perActivity[s.uid] = {
      plannedPct: planned, realPct: real,
      deviationPP: planned !== null && real !== null ? real - planned : null,
      status: 'resumo', late: false
    };
    s._rollupStart = minDate(desc, 'start');
    s._rollupFinish = maxDate(desc, 'finish');
    s._rollupDurationH = desc.reduce(function (sum, a) { return sum + a.durationH; }, 0);
  });

  // Frentes (EAP nível 1)
  var groupMap = {}, groupOrder = [];
  calcLeaves.concat(milestones).forEach(function (a) {
    if (!groupMap[a.groupKey]) {
      groupMap[a.groupKey] = { key: a.groupKey, name: a.groupName, code: a.groupCode, leaves: [] };
      groupOrder.push(a.groupKey);
    }
    if (!a.isMilestone) groupMap[a.groupKey].leaves.push(a);
    else groupMap[a.groupKey].milestone = a;
  });
  var groups = groupOrder.map(function (k) {
    var g = groupMap[k];
    var all = g.leaves.concat(g.milestone ? [g.milestone] : []);
    g.start = minDate(all, 'start');
    g.finish = maxDate(all, 'finish');
    g.baselineStart = minDate(g.leaves, 'baselineStart');
    g.baselineFinish = maxDate(g.leaves, 'baselineFinish');
    g.realPct = weightedPct(g.leaves, function (a) { return a.percent; });
    g.plannedPct = (hasBaseline || partialBaseline)
      ? weightedPct(g.leaves.filter(function (a) { return a.baselineStart; }),
          function (a) { return plannedFractionAt(a, statusDate) * 100; })
      : null;
    g.deviationPP = g.plannedPct !== null && g.realPct !== null ? g.realPct - g.plannedPct : null;
    g.durationH = g.leaves.reduce(function (s, a) { return s + a.durationH; }, 0);
    return g;
  }).filter(function (g) { return g.leaves.length || g.milestone; });

  // Curva S (pontos semanais)
  var curveStart = inicioBaseline || inicioProjeto;
  var curveEnd = entregaBaseline || entregaPrevista;
  if (tendenciaDate && tendenciaDate > curveEnd) curveEnd = tendenciaDate;
  if (entregaPrevista && entregaPrevista > curveEnd) curveEnd = entregaPrevista;
  var curvePoints = [];
  if (curveStart && curveEnd && curveEnd >= curveStart) {
    var dates = [];
    var d = toDay(curveStart);
    var end = toDay(curveEnd);
    while (d <= end) { dates.push(new Date(d)); d = addDays(d, 7); }
    if (dates[dates.length - 1] < end) dates.push(end);
    var sd = toDay(statusDate);
    if (sd >= toDay(curveStart) && sd <= end &&
        !dates.some(function (x) { return x.getTime() === sd.getTime(); })) {
      dates.push(sd);
      dates.sort(function (a, b) { return a - b; });
    }
    curvePoints = dates.map(function (date) {
      var planned = (hasBaseline || partialBaseline)
        ? weightedPct(withBaseline, function (a) { return plannedFractionAt(a, date) * 100; })
        : null;
      var realized = date <= sd
        ? weightedPct(calcLeaves, function (a) { return a.percent * realizedFractionAt(a, date, statusDate); })
        : null;
      return { date: date, planned: planned, realized: realized };
    });
  }

  return {
    statusDate: statusDate, contractualDate: contractualDate,
    leaves: calcLeaves, milestones: milestones, totalDurationH: totalDurationH,
    hasBaseline: hasBaseline, partialBaseline: partialBaseline,
    realPct: realPct, plannedPct: plannedPct, adherence: adherence,
    deviationPP: deviationPP,
    entregaPrevista: entregaPrevista, entregaBaseline: entregaBaseline,
    tendenciaDate: tendenciaDate, prazoConsumido: prazoConsumido,
    inicioProjeto: inicioProjeto, inicioBaseline: inicioBaseline,
    counts: counts, perActivity: perActivity, groups: groups,
    curvePoints: curvePoints
  };
}

/* ============================ Renderização ============================ */

var STATUS_LABEL = {
  'finalizada': 'Finalizada', 'em-execucao': 'Em execução',
  'futura': 'Futura', 'marco': 'Marco', 'resumo': 'Resumo'
};

/* Curva S em SVG (previsto × realizado + tendência) */
function renderCurveSVG(metrics) {
  var pts = metrics.curvePoints;
  if (!pts.length) return '<p class="muted">Curva S indisponível para este arquivo.</p>';
  var W = 880, H = 340, padL = 46, padR = 16, padT = 18, padB = 38;
  var iw = W - padL - padR, ih = H - padT - padB;
  var t0 = pts[0].date.getTime(), t1 = pts[pts.length - 1].date.getTime();
  if (t1 <= t0) t1 = t0 + DAY_MS;
  function X(d) { return padL + ((d.getTime() - t0) / (t1 - t0)) * iw; }
  function Y(v) { return padT + ih - (clamp(v, 0, 100) / 100) * ih; }
  var s = '';
  s += '<svg viewBox="0 0 ' + W + ' ' + H + '" class="curve" role="img" aria-label="Curva S">';
  // grade horizontal 0–100
  for (var g = 0; g <= 100; g += 25) {
    s += '<line x1="' + padL + '" y1="' + Y(g) + '" x2="' + (W - padR) + '" y2="' + Y(g) + '" class="grid"/>';
    s += '<text x="' + (padL - 6) + '" y="' + (Y(g) + 4) + '" class="axis" text-anchor="end">' + g + '%</text>';
  }
  // rótulos de mês
  var seenMonths = {};
  pts.forEach(function (p) {
    var key = p.date.getUTCFullYear() + '-' + p.date.getUTCMonth();
    if (seenMonths[key]) return;
    seenMonths[key] = true;
    var label = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][p.date.getUTCMonth()] +
      '/' + String(p.date.getUTCFullYear()).slice(2);
    s += '<text x="' + X(p.date) + '" y="' + (H - 12) + '" class="axis" text-anchor="middle">' + label + '</text>';
  });
  function polyline(values, cls) {
    var coords = values.filter(function (v) { return v.y !== null && v.y !== undefined; })
      .map(function (v) { return X(v.date).toFixed(1) + ',' + Y(v.y).toFixed(1); });
    return coords.length > 1
      ? '<polyline points="' + coords.join(' ') + '" class="' + cls + '" fill="none"/>'
      : '';
  }
  s += polyline(pts.map(function (p) { return { date: p.date, y: p.planned }; }), 'line-planned');
  s += polyline(pts.map(function (p) { return { date: p.date, y: p.realized }; }), 'line-realized');
  // tendência: da data de status (real atual) até 100% na data de tendência
  if (metrics.tendenciaDate && metrics.realPct !== null) {
    var sd = metrics.statusDate;
    s += '<line x1="' + X(sd) + '" y1="' + Y(metrics.realPct) + '" x2="' +
      X(metrics.tendenciaDate) + '" y2="' + Y(100) + '" class="line-trend"/>';
    s += '<circle cx="' + X(sd) + '" cy="' + Y(metrics.realPct) + '" r="4" class="dot-realized"/>';
  }
  // linha da data de status
  var sdX = X(metrics.statusDate);
  if (sdX >= padL && sdX <= W - padR) {
    s += '<line x1="' + sdX + '" y1="' + padT + '" x2="' + sdX + '" y2="' + (padT + ih) + '" class="line-status"/>';
    s += '<text x="' + sdX + '" y="' + (padT - 5) + '" class="axis" text-anchor="middle">status ' +
      fmtDate(metrics.statusDate) + '</text>';
  }
  s += '</svg>';
  s += '<div class="legend">' +
    (metrics.hasBaseline || metrics.partialBaseline
      ? '<span><i class="sw planned"></i>Previsto acumulado (baseline)</span>' : '') +
    '<span><i class="sw realized"></i>Realizado acumulado</span>' +
    (metrics.tendenciaDate ? '<span><i class="sw trend"></i>Tendência</span>' : '') +
    '</div>';
  if (!metrics.hasBaseline && !metrics.partialBaseline) {
    s += '<p class="warn">Sem linha de base no arquivo: a curva prevista e a tendência não são calculadas. ' +
      'Exporte o cronograma incluindo a baseline para habilitar previsto, aderência e atrasadas.</p>';
  }
  return s;
}

/* Gantt por frente (EAP nível 1) */
function renderGantt(metrics) {
  var groups = metrics.groups;
  if (!groups.length) return '<p class="muted">Sem frentes para exibir.</p>';
  var starts = [], finishes = [];
  groups.forEach(function (g) {
    if (g.start) starts.push(g.start);
    if (g.baselineStart) starts.push(g.baselineStart);
    if (g.finish) finishes.push(g.finish);
    if (g.baselineFinish) finishes.push(g.baselineFinish);
  });
  if (metrics.entregaPrevista) finishes.push(metrics.entregaPrevista);
  var t0 = Math.min.apply(null, starts.map(function (d) { return toDay(d).getTime(); }));
  var t1 = Math.max.apply(null, finishes.map(function (d) { return toDay(d).getTime(); }));
  if (t1 <= t0) t1 = t0 + 30 * DAY_MS;
  function pct(d) { return ((toDay(d).getTime() - t0) / (t1 - t0)) * 100; }
  // cabeçalho de meses
  var months = '';
  var cur = new Date(t0);
  cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), 1));
  while (cur.getTime() <= t1) {
    var left = clamp(((cur.getTime() - t0) / (t1 - t0)) * 100, 0, 100);
    var label = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][cur.getUTCMonth()] +
      '/' + String(cur.getUTCFullYear()).slice(2);
    months += '<span class="gantt-month" style="left:' + left.toFixed(2) + '%">' + label + '</span>';
    cur = new Date(Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth() + 1, 1));
  }
  var statusLeft = clamp(pct(metrics.statusDate), 0, 100);
  var rows = groups.map(function (g) {
    var bar = '', baseBar = '';
    if (g.start && g.finish) {
      var l = pct(g.start), w = Math.max(0.6, pct(g.finish) - l);
      var fill = g.realPct === null ? 0 : clamp(g.realPct, 0, 100);
      bar = '<div class="gantt-bar" style="left:' + l.toFixed(2) + '%;width:' + w.toFixed(2) + '%">' +
        '<div class="gantt-fill" style="width:' + fill.toFixed(1) + '%"></div></div>';
    }
    if (g.baselineStart && g.baselineFinish) {
      var bl = pct(g.baselineStart), bw = Math.max(0.6, pct(g.baselineFinish) - bl);
      baseBar = '<div class="gantt-baseline" style="left:' + bl.toFixed(2) + '%;width:' + bw.toFixed(2) + '%"></div>';
    }
    var info = 'Real ' + fmtPct(g.realPct) +
      (g.plannedPct !== null ? ' · Prev ' + fmtPct(g.plannedPct) + ' · Desvio ' + fmtPP(g.deviationPP) : '') +
      (g.start && g.finish ? ' · ' + fmtDate(g.start) + ' a ' + fmtDate(g.finish) : '');
    return '<div class="gantt-row">' +
      '<div class="gantt-label"><strong>' + esc(g.name) + '</strong><span>' + esc(info) + '</span></div>' +
      '<div class="gantt-track">' + baseBar + bar +
      '<div class="gantt-status" style="left:' + statusLeft.toFixed(2) + '%"></div></div></div>';
  }).join('');
  return '<div class="gantt"><div class="gantt-months"><div class="gantt-label"></div>' +
    '<div class="gantt-track months">' + months + '</div></div>' + rows + '</div>' +
    '<div class="legend"><span><i class="sw realized"></i>Realizado</span>' +
    '<span><i class="sw bar-rest"></i>Período previsto</span>' +
    (metrics.hasBaseline || metrics.partialBaseline
      ? '<span><i class="sw baseline"></i>Linha de base</span>' : '') +
    '<span><i class="sw status-line"></i>Data de status</span></div>';
}

/* Painel da obra (cards) */
function renderPanel(model, metrics) {
  var m = metrics;
  var seal = '';
  if (!m.hasBaseline && !m.partialBaseline) seal = '<span class="seal seal-warn">SEM LINHA DE BASE</span>';
  else if (m.partialBaseline) seal = '<span class="seal seal-warn">LINHA DE BASE PARCIAL</span>';
  else seal = '<span class="seal seal-ok">COM LINHA DE BASE</span>';

  var entregaInfo = '';
  if (m.entregaBaseline) entregaInfo += 'baseline ' + fmtDate(m.entregaBaseline);
  if (m.tendenciaDate) entregaInfo += (entregaInfo ? ' · ' : '') + 'tendência ' + fmtDate(m.tendenciaDate);
  if (m.contractualDate && m.entregaPrevista) {
    var diffDays = Math.round((toDay(m.entregaPrevista) - toDay(m.contractualDate)) / DAY_MS);
    entregaInfo += (entregaInfo ? ' · ' : '') + 'contratual ' + fmtDate(m.contractualDate) +
      ' (' + (diffDays > 0 ? '+' + diffDays + ' dias' : diffDays < 0 ? diffDays + ' dias' : 'no prazo') + ')';
  }
  var prazo = m.prazoConsumido
    ? fmtPct(m.prazoConsumido.pct) + '<small>' + m.prazoConsumido.elapsedWD + ' de ' +
      m.prazoConsumido.totalWD + ' dias úteis</small>'
    : '—<small>' + (m.hasBaseline ? '' : 'requer linha de base ou data contratual') + '</small>';

  var aderencia = m.adherence !== null
    ? fmtPct(m.adherence) + '<small>desvio ' + fmtPP(m.deviationPP) + '</small>'
    : '—<small>sem linha de base</small>';

  var cards =
    '<div class="cards">' +
    '<div class="card"><span class="card-title">Avanço real × previsto</span>' +
      '<span class="card-value">' + fmtPct(m.realPct) +
      (m.plannedPct !== null ? ' <span class="vs">× ' + fmtPct(m.plannedPct) + '</span>' : '') + '</span>' +
      '<small>' + m.leaves.length + ' atividades no cálculo · ' + Math.round(m.totalDurationH) + ' h</small></div>' +
    '<div class="card"><span class="card-title">Aderência</span>' +
      '<span class="card-value">' + aderencia + '</span></div>' +
    '<div class="card"><span class="card-title">Entrega prevista</span>' +
      '<span class="card-value">' + fmtDate(m.entregaPrevista) + '</span>' +
      '<small>' + esc(entregaInfo) + '</small></div>' +
    '<div class="card"><span class="card-title">Prazo consumido</span>' +
      '<span class="card-value">' + prazo + '</span></div>' +
    '</div>';

  var c = m.counts;
  var totalAtiv = m.leaves.length;
  function statusCard(key, label, n, cls) {
    var pctTxt = totalAtiv ? ' (' + Math.round((n / totalAtiv) * 100) + '%)' : '';
    return '<button type="button" class="status-card ' + cls + '" data-status-filter="' + key + '">' +
      '<strong>' + n + '</strong><span>' + label + pctTxt + '</span></button>';
  }
  var statusCards = '<div class="status-cards">' +
    statusCard('finalizada', 'Finalizadas', c.finalizadas, 'st-done') +
    statusCard('em-execucao', 'Em execução', c.emExecucao, 'st-run') +
    (m.hasBaseline || m.partialBaseline
      ? statusCard('atrasada', 'Atrasadas', c.atrasadas, 'st-late')
      : '<div class="status-card st-off"><strong>—</strong><span>Atrasadas (sem baseline)</span></div>') +
    statusCard('futura', 'Futuras', c.futuras, 'st-future') +
    (c.marcos ? statusCard('marco', 'Marcos', c.marcos, 'st-mile') : '') +
    '</div>';

  return '<section class="panel-head">' +
    '<h2>' + esc(model.name) + '</h2>' +
    '<p class="muted">Avanço em ' + fmtDate(m.statusDate) + ' · ' + esc(model.formatLabel) +
    ' · ' + esc(model.fileName || '') + ' ' + seal + '</p>' +
    (model.warnings && model.warnings.length
      ? '<div class="warnings">' + model.warnings.map(function (w) {
          return '<p class="warn">' + esc(w) + '</p>';
        }).join('') + '</div>'
      : '') +
    '</section>' + cards +
    '<h3>Status das atividades</h3>' + statusCards +
    '<h3>Curva S</h3>' + renderCurveSVG(m) +
    '<h3>Gantt por frente (EAP nível 1)</h3>' + renderGantt(m);
}

/* Tabela do cronograma */
function activityRowHTML(model, metrics, act, opts) {
  var info = metrics.perActivity[act.uid] || {};
  var isSummary = act.isSummary;
  var real = isSummary ? info.realPct : act.percent;
  var start = act.start || act._rollupStart;
  var finish = act.finish || act._rollupFinish;
  var durH = isSummary ? (act._rollupDurationH || 0) : act.durationH;
  var durTxt = act.isMilestone ? '0 d' : (durH / 8).toFixed(durH % 8 === 0 ? 0 : 1).replace('.', ',') + ' d';
  var statusTxt = STATUS_LABEL[info.status] || '';
  if (info.late) statusTxt += ' · Atrasada';
  var toggle = isSummary
    ? '<button type="button" class="toggle" data-toggle="' + esc(act.uid) + '" aria-label="Expandir/recolher">' +
      (opts.collapsed.has(act.uid) ? '▸' : '▾') + '</button>'
    : '<span class="toggle-spacer"></span>';
  var indent = (act.level - 1) * 18;
  return '<tr data-uid="' + esc(act.uid) + '" class="' +
      (isSummary ? 'row-summary' : '') + (info.late ? ' row-late' : '') + '">' +
    '<td class="col-eap">' + esc(act.code) + '</td>' +
    '<td class="col-name" style="padding-left:' + (8 + indent) + 'px">' + toggle +
      (act.isMilestone ? '<span class="mile">◆</span> ' : '') + esc(act.name) + '</td>' +
    '<td>' + fmtDate(start) + '</td>' +
    '<td>' + fmtDate(finish) + '</td>' +
    '<td class="num">' + durTxt + '</td>' +
    '<td class="num">' + fmtPct(info.plannedPct) + '</td>' +
    '<td class="num">' + fmtPct(real) + '</td>' +
    '<td class="num">' + fmtPP(info.deviationPP) + '</td>' +
    '<td><span class="badge st-' + esc(info.status || '') + (info.late ? ' is-late' : '') + '">' +
      esc(statusTxt) + '</span></td></tr>';
}

function renderScheduleTable(model, metrics, view) {
  // view: { search, statusFilter, maxLevel, collapsed:Set }
  var acts = model.activities;
  var byUid = {};
  acts.forEach(function (a) { byUid[a.uid] = a; });
  var search = (view.search || '').trim().toLowerCase();
  function matches(a) {
    var info = metrics.perActivity[a.uid] || {};
    if (view.statusFilter && view.statusFilter !== 'todas') {
      if (view.statusFilter === 'atrasada') { if (!info.late) return false; }
      else if (info.status !== view.statusFilter) return false;
    }
    if (search) {
      var hay = (a.name + ' ' + a.code).toLowerCase();
      if (hay.indexOf(search) === -1) return false;
    }
    return true;
  }
  var filtering = search || (view.statusFilter && view.statusFilter !== 'todas');
  var visible = {};
  acts.forEach(function (a) {
    if (filtering) {
      if (matches(a)) {
        visible[a.uid] = true;
        var p = a.parentUid;
        while (p) { visible[p] = true; p = byUid[p] ? byUid[p].parentUid : null; }
      }
    } else {
      if (view.maxLevel && a.level > view.maxLevel) return;
      // oculto se algum ancestral estiver recolhido
      var anc = a.parentUid, hidden = false;
      while (anc) {
        if (view.collapsed.has(anc)) { hidden = true; break; }
        anc = byUid[anc] ? byUid[anc].parentUid : null;
      }
      if (!hidden) visible[a.uid] = true;
    }
  });
  var rows = acts.filter(function (a) { return visible[a.uid]; })
    .map(function (a) { return activityRowHTML(model, metrics, a, view); }).join('');
  if (!rows) rows = '<tr><td colspan="9" class="muted center">Nenhuma atividade para os filtros atuais.</td></tr>';
  return '<div class="table-wrap"><table class="schedule"><thead><tr>' +
    '<th>EAP</th><th>Atividade</th><th>Início</th><th>Término</th><th class="num">Duração</th>' +
    '<th class="num">% Previsto</th><th class="num">% Real</th><th class="num">Desvio</th><th>Status</th>' +
    '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function renderActivityDetail(model, metrics, uid) {
  var byUid = {};
  model.activities.forEach(function (a) { byUid[a.uid] = a; });
  var a = byUid[uid];
  if (!a) return '';
  var info = metrics.perActivity[uid] || {};
  function names(list) {
    if (!list || !list.length) return '—';
    return list.map(function (id) {
      var t = byUid[id];
      return t ? esc((t.code ? t.code + ' ' : '') + t.name) : esc(id);
    }).join('; ');
  }
  var real = a.isSummary ? info.realPct : a.percent;
  return '<div class="detail"><h4>' + esc((a.code ? a.code + ' · ' : '') + a.name) + '</h4>' +
    '<dl>' +
    '<dt>Status</dt><dd>' + esc(STATUS_LABEL[info.status] || '') + (info.late ? ' · Atrasada' : '') + '</dd>' +
    '<dt>Previsto (atual)</dt><dd>' + fmtDate(a.start || a._rollupStart) + ' a ' + fmtDate(a.finish || a._rollupFinish) + '</dd>' +
    '<dt>Linha de base</dt><dd>' + (a.baselineStart
      ? fmtDate(a.baselineStart) + ' a ' + fmtDate(a.baselineFinish) : '—') + '</dd>' +
    '<dt>Real</dt><dd>' + (a.actualStart
      ? fmtDate(a.actualStart) + (a.actualFinish ? ' a ' + fmtDate(a.actualFinish) : ' (em andamento)')
      : '—') + '</dd>' +
    '<dt>Avanço</dt><dd>real ' + fmtPct(real) + ' · previsto ' + fmtPct(info.plannedPct) +
      ' · desvio ' + fmtPP(info.deviationPP) + '</dd>' +
    '<dt>Predecessoras</dt><dd>' + names(a.predecessors) + '</dd>' +
    '<dt>Sucessoras</dt><dd>' + names(a.successors) + '</dd>' +
    '</dl></div>';
}

/* ============================ Interface (navegador) ============================ */

function decodeFileText(buffer) {
  var utf8 = new TextDecoder('utf-8').decode(buffer);
  // XER antigo costuma vir em Windows-1252: se o UTF-8 gerar muitos �, tenta 1252
  var bad = (utf8.match(/�/g) || []).length;
  if (bad > 5) {
    try { return new TextDecoder('windows-1252').decode(buffer); } catch (e) { /* mantém UTF-8 */ }
  }
  return utf8;
}

function initApp() {
  var state = {
    model: null, metrics: null,
    statusDate: null, contractualDate: null,
    tab: 'painel',
    view: { search: '', statusFilter: 'todas', maxLevel: 0, collapsed: new Set() },
    detailUid: null
  };
  var el = function (id) { return document.getElementById(id); };
  var importScreen = el('import-screen');
  var appScreen = el('app-screen');
  var errorBox = el('import-error');

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = !msg;
  }
  function toInputDate(d) {
    if (!d) return '';
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') +
      '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  function fromInputDate(v) {
    if (!v) return null;
    var p = v.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }

  function recompute() {
    state.metrics = computeMetrics(state.model, {
      statusDate: state.statusDate,
      contractualDate: state.contractualDate
    });
    render();
  }
  function render() {
    if (!state.model) return;
    el('tab-painel').classList.toggle('active', state.tab === 'painel');
    el('tab-cronograma').classList.toggle('active', state.tab === 'cronograma');
    el('view-painel').hidden = state.tab !== 'painel';
    el('view-cronograma').hidden = state.tab !== 'cronograma';
    if (state.tab === 'painel') {
      el('view-painel').innerHTML = renderPanel(state.model, state.metrics);
      Array.prototype.forEach.call(
        el('view-painel').querySelectorAll('[data-status-filter]'),
        function (btn) {
          btn.addEventListener('click', function () {
            state.view.statusFilter = btn.getAttribute('data-status-filter');
            el('filter-status').value = state.view.statusFilter;
            state.tab = 'cronograma';
            render();
          });
        });
    } else {
      el('schedule-table').innerHTML = renderScheduleTable(state.model, state.metrics, state.view);
      el('activity-detail').innerHTML = state.detailUid
        ? renderActivityDetail(state.model, state.metrics, state.detailUid) : '';
      Array.prototype.forEach.call(
        el('schedule-table').querySelectorAll('[data-toggle]'),
        function (btn) {
          btn.addEventListener('click', function (ev) {
            ev.stopPropagation();
            var uid = btn.getAttribute('data-toggle');
            if (state.view.collapsed.has(uid)) state.view.collapsed.delete(uid);
            else state.view.collapsed.add(uid);
            render();
          });
        });
      Array.prototype.forEach.call(
        el('schedule-table').querySelectorAll('tbody tr[data-uid]'),
        function (row) {
          row.addEventListener('click', function () {
            state.detailUid = row.getAttribute('data-uid');
            render();
          });
        });
    }
  }

  function loadFile(file) {
    if (!file) return;
    var mppMsg = mppGuidanceFor(file.name);
    if (mppMsg) { showError(mppMsg); return; }
    showError('');
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var text = decodeFileText(reader.result);
        var model = parseScheduleFile(text, file.name);
        state.model = model;
        state.statusDate = model.statusDate || new Date();
        // Contratual pré-preenchida com a data final do projeto importado;
        // a partir daqui só muda se o usuário editar o campo.
        state.contractualDate = defaultContractualDate(model);
        state.view = { search: '', statusFilter: 'todas', maxLevel: 0, collapsed: new Set() };
        state.detailUid = null;
        state.tab = 'painel';
        el('status-date').value = toInputDate(state.statusDate);
        el('contractual-date').value = toInputDate(state.contractualDate);
        el('filter-search').value = '';
        el('filter-status').value = 'todas';
        el('filter-level').value = '0';
        importScreen.hidden = true;
        appScreen.hidden = false;
        recompute();
      } catch (err) {
        showError('Não foi possível ler o arquivo: ' + err.message);
      }
    };
    reader.onerror = function () { showError('Erro ao ler o arquivo selecionado.'); };
    reader.readAsArrayBuffer(file);
  }

  var fileInput = el('file-input');
  el('btn-choose').addEventListener('click', function () { fileInput.click(); });
  fileInput.addEventListener('change', function () {
    loadFile(fileInput.files[0]);
    fileInput.value = '';
  });
  var drop = el('drop-zone');
  ['dragenter', 'dragover'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('dragging'); });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('dragging'); });
  });
  drop.addEventListener('drop', function (e) {
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    loadFile(f);
  });
  drop.addEventListener('click', function (e) {
    if (e.target.id !== 'btn-choose') fileInput.click();
  });

  el('btn-other').addEventListener('click', function () {
    state.model = null; state.metrics = null;
    appScreen.hidden = true;
    importScreen.hidden = false;
    showError('');
  });
  el('status-date').addEventListener('change', function (e) {
    state.statusDate = fromInputDate(e.target.value) || state.statusDate;
    recompute();
  });
  el('contractual-date').addEventListener('change', function (e) {
    state.contractualDate = fromInputDate(e.target.value);
    recompute();
  });
  el('tab-painel').addEventListener('click', function () { state.tab = 'painel'; render(); });
  el('tab-cronograma').addEventListener('click', function () { state.tab = 'cronograma'; render(); });
  el('filter-search').addEventListener('input', function (e) {
    state.view.search = e.target.value; render();
  });
  el('filter-status').addEventListener('change', function (e) {
    state.view.statusFilter = e.target.value; render();
  });
  el('filter-level').addEventListener('change', function (e) {
    state.view.maxLevel = parseInt(e.target.value, 10) || 0; render();
  });
  el('btn-expand').addEventListener('click', function () {
    state.view.collapsed.clear(); render();
  });
  el('btn-collapse').addEventListener('click', function () {
    state.model.activities.forEach(function (a) {
      if (a.isSummary) state.view.collapsed.add(a.uid);
    });
    render();
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }
}

/* Exportações para o teste em Node (mesmo código de produção) */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    parseXML: parseXML,
    parseScheduleFile: parseScheduleFile,
    defaultContractualDate: defaultContractualDate,
    mppGuidanceFor: mppGuidanceFor,
    MPP_MESSAGE: MPP_MESSAGE,
    parseMSProjectXML: parseMSProjectXML,
    parseP6XML: parseP6XML,
    parseXER: parseXER,
    computeMetrics: computeMetrics,
    plannedFractionAt: plannedFractionAt,
    countWeekdays: countWeekdays,
    addWorkingDays: addWorkingDays,
    renderPanel: renderPanel,
    renderScheduleTable: renderScheduleTable,
    fmtDate: fmtDate, fmtPct: fmtPct, fmtPP: fmtPP
  };
}
