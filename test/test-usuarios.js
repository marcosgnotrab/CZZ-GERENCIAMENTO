/* Testes da gestão de usuários com vínculo por projeto (issue #46). */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const app = require(path.join(__dirname, '..', 'app.js'));
const clientSource = fs.readFileSync(path.join(__dirname, '..', 'supabase-client.js'), 'utf8');
const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const htmlSource = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const swSource = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const ciSource = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'testes.yml'), 'utf8');

let checks = 0;
function check(label, actual, expected) {
  assert.deepStrictEqual(actual, expected, label);
  checks++;
  console.log('  OK  ' + label);
}

function storage() {
  const data = {};
  return {
    getItem: function (key) { return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null; },
    setItem: function (key, value) { data[key] = String(value); },
    removeItem: function (key) { delete data[key]; }
  };
}

function response(data, status) {
  return {
    ok: status === undefined || (status >= 200 && status < 300),
    status: status || 200,
    text: function () { return Promise.resolve(data === null ? '' : JSON.stringify(data)); }
  };
}

function setupClient(fetchImpl) {
  const win = {
    CZZ_GESTAO_CONFIG: { SUPABASE_URL: 'https://example.supabase.co/', SUPABASE_ANON_KEY: 'public-key' },
    localStorage: storage(),
    fetch: fetchImpl
  };
  vm.runInNewContext(clientSource, {
    window: win,
    Promise: Promise,
    Object: Object,
    JSON: JSON,
    Date: Date,
    Array: Array,
    encodeURIComponent: encodeURIComponent
  });
  win.localStorage.setItem('czz-gestao-sessao-remota', JSON.stringify({
    access_token: 'access-mestre',
    refresh_token: 'refresh-mestre',
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'auth-marcos' }
  }));
  return { win: win, api: win.CZZSupabase };
}

function flush() {
  return new Promise(function (resolve) { setTimeout(resolve, 10); });
}

function makeFakeElement(id) {
  const listeners = {};
  return {
    id: id,
    hidden: true,
    innerHTML: '',
    textContent: '',
    value: '',
    checked: false,
    disabled: false,
    style: {},
    classList: {
      add: function () {},
      remove: function () {},
      toggle: function () {},
      contains: function () { return false; }
    },
    addEventListener: function (type, fn) {
      listeners[type] = listeners[type] || [];
      listeners[type].push(fn);
    },
    dispatch: function (type, ev) {
      (listeners[type] || []).forEach(function (fn) { fn(ev); });
    },
    querySelector: function () { return null; },
    querySelectorAll: function () { return []; },
    setAttribute: function () {},
    getAttribute: function () { return null; },
    focus: function () {},
    click: function () {}
  };
}

function setupUi(supabaseMock, usuario) {
  const elements = {};
  [
    'login-screen', 'login-form', 'login-error', 'login-submit', 'auth-user',
    'auth-user-label', 'login-email', 'login-password', 'login-password-toggle',
    'btn-logout', 'app-shell', 'projects-screen', 'projects-content',
    'users-screen', 'users-content', 'import-screen', 'app-screen',
    'remote-back-row', 'remote-project-toolbar-context', 'btn-back-projects-import',
    'btn-back-projects', 'file-input', 'json-input', 'foto-input',
    'foto-diario-input', 'import-error', 'status-date', 'contractual-date',
    'btn-other', 'btn-projeto', 'btn-export', 'btn-import', 'btn-back',
    'drop-zone', 'btn-choose', 'btn-skip-import'
  ].forEach(function (id) {
    elements[id] = makeFakeElement(id);
  });
  const doc = {
    readyState: 'complete',
    documentElement: { classList: { add: function () {}, remove: function () {} } },
    getElementById: function (id) {
      if (!elements[id]) elements[id] = makeFakeElement(id);
      return elements[id];
    },
    addEventListener: function () {}
  };
  const supabaseApi = Object.assign({
    sessaoAtual: function () { return Promise.resolve({ access_token: 'tok', user: { id: 'u' } }); },
    perfil: function () { return Promise.resolve(usuario); }
  }, supabaseMock);
  const win = {
    CZZSupabase: supabaseApi,
    USUARIO_ATUAL: usuario,
    localStorage: storage(),
    sessionStorage: storage(),
    addEventListener: function () {}
  };
  const sandbox = {
    window: win,
    document: doc,
    localStorage: win.localStorage,
    sessionStorage: win.sessionStorage,
    navigator: { onLine: true },
    Promise: Promise,
    Object: Object,
    Array: Array,
    JSON: JSON,
    Date: Date,
    Math: Math,
    Set: Set,
    Map: Map,
    RegExp: RegExp,
    Error: Error,
    Number: Number,
    String: String,
    Boolean: Boolean,
    parseInt: parseInt,
    parseFloat: parseFloat,
    isNaN: isNaN,
    encodeURIComponent: encodeURIComponent,
    setTimeout: setTimeout,
    clearTimeout: clearTimeout,
    console: console
  };
  vm.runInNewContext(appSource, sandbox);
  return { win: win, elements: elements, sandbox: sandbox };
}

async function run() {
  const perfisBase = [
    { usuario_id: 'ze', nome: 'Zé Consulta', papel: 'consulta' },
    { usuario_id: 'mia', nome: 'Mia', papel: 'gestor' },
    { usuario_id: 'marcos', nome: 'Marcos', papel: 'mestre' },
    { usuario_id: 'bruno', nome: 'Bruno Operador', papel: 'operador' },
    { usuario_id: 'dilma', nome: 'Dilma', papel: 'mestre' },
    { usuario_id: 'alia', nome: 'Alia', papel: 'gestor' },
    { usuario_id: 'ana', nome: 'Ana Consulta', papel: 'consulta' },
    { usuario_id: 'carlos', nome: 'Carlos Operador', papel: 'operador' }
  ];
  const obrasBase = [
    { id: 'obra-2', projeto: 'Residencial Beta', obra: 'Torre B', status: 'ativa' },
    { id: 'obra-1', projeto: 'Comercial Alfa', obra: 'Bloco A', status: 'pausada' },
    { id: 'obra-arq', projeto: 'Obra Arquivada', obra: 'Antiga', status: 'arquivada' }
  ];
  const vinculosBase = [
    { usuario_id: 'bruno', obra_id: 'obra-1' }
  ];

  console.log('=== D5: Camada de dados em supabase-client.js ===');
  {
    const calls = [];
    const ctx = setupClient(function (url, options) {
      calls.push({ url: url, options: options });
      if (url.indexOf('/rest/v1/perfis') !== -1 && options.method === 'GET') {
        return Promise.resolve(response(perfisBase));
      }
      if (url.indexOf('/rest/v1/perfis') !== -1 && options.method === 'PATCH') {
        return Promise.resolve(response([{ usuario_id: 'alia', nome: 'Alia', papel: 'operador' }]));
      }
      if (url.indexOf('/rest/v1/usuarios_obras') !== -1 && options.method === 'GET') {
        return Promise.resolve(response(vinculosBase));
      }
      if (url.indexOf('/rest/v1/usuarios_obras') !== -1 && options.method === 'POST') {
        return Promise.resolve(response([{ usuario_id: 'bruno', obra_id: 'obra-2' }]));
      }
      if (url.indexOf('/rest/v1/usuarios_obras') !== -1 && options.method === 'DELETE') {
        return Promise.resolve(response(null, 204));
      }
      return Promise.resolve(response([]));
    });

    const listed = await ctx.api.listarPerfis();
    check('listarPerfis consulta /rest/v1/perfis com select esperado',
      calls[0].url, 'https://example.supabase.co/rest/v1/perfis?select=usuario_id,nome,papel');
    check('listarPerfis retorna perfis normalizados', listed.length, perfisBase.length);

    const patched = await ctx.api.atualizarPapel('alia', 'operador');
    const patchCall = calls.find(function (c) { return c.options.method === 'PATCH'; });
    check('atualizarPapel usa PATCH com usuario_id',
      patchCall.url, 'https://example.supabase.co/rest/v1/perfis?usuario_id=eq.alia');
    check('atualizarPapel envia novo papel no corpo',
      JSON.parse(patchCall.options.body), { papel: 'operador' });
    check('atualizarPapel retorna perfil atualizado', patched.papel, 'operador');

    const vincs = await ctx.api.listarVinculos();
    const getVinc = calls.find(function (c) {
      return c.url.indexOf('/usuarios_obras') !== -1 && c.options.method === 'GET';
    });
    check('listarVinculos consulta /rest/v1/usuarios_obras',
      getVinc.url, 'https://example.supabase.co/rest/v1/usuarios_obras?select=usuario_id,obra_id');
    check('listarVinculos retorna array', vincs, vinculosBase);

    await ctx.api.vincularObra('bruno', 'obra-2');
    const postVinc = calls.find(function (c) { return c.options.method === 'POST'; });
    check('vincularObra emite POST em usuarios_obras',
      postVinc.url, 'https://example.supabase.co/rest/v1/usuarios_obras');
    check('vincularObra envia usuario_id e obra_id',
      JSON.parse(postVinc.options.body), { usuario_id: 'bruno', obra_id: 'obra-2' });

    await ctx.api.desvincularObra('bruno', 'obra-1');
    const delVinc = calls.find(function (c) { return c.options.method === 'DELETE'; });
    check('desvincularObra emite DELETE em usuarios_obras com PK composta',
      delVinc.url, 'https://example.supabase.co/rest/v1/usuarios_obras?usuario_id=eq.bruno&obra_id=eq.obra-1');
  }
  {
    const ctx = setupClient(function () { return Promise.resolve(response([], 200)); });
    let erroVazio = '';
    try { await ctx.api.atualizarPapel('alia', 'consulta'); } catch (err) { erroVazio = err.message; }
    check('atualizarPapel falha se resposta vier vazia (RLS silencioso)',
      erroVazio.length > 0, true);
  }
  {
    const ctx = setupClient(function () { return Promise.resolve(response({ msg: 'Acesso negado pelo RLS' }, 403)); });
    let rlsMsg = '';
    try { await ctx.api.vincularObra('bruno', 'obra-2'); } catch (err) { rlsMsg = err.message; }
    check('erro RLS em vincularObra propaga mensagem clara', rlsMsg, 'Acesso negado pelo RLS');
  }
  {
    const ctx = setupClient(function () { return Promise.reject(new Error('sem rede')); });
    let netMsg = '';
    try { await ctx.api.atualizarPapel('alia', 'gestor'); } catch (err) { netMsg = err.message; }
    check('erro de rede em atualizarPapel é tratável',
      netMsg.indexOf('sem rede') !== -1 || netMsg.indexOf('Falha de rede') !== -1, true);
  }

  console.log('=== D1: Permissão e acesso (Mestre-only) ===');
  ['gestor', 'operador', 'consulta'].forEach(function (papel) {
    global.window = { CZZSupabase: {}, USUARIO_ATUAL: { usuario_id: 'u1', papel: papel } };
    check(papel + ' não tem permissão gerenciar-usuarios', app.pode('gerenciar-usuarios'), false);
    check('renderUsuariosHtml retorna vazio para ' + papel,
      app.renderUsuariosHtml(perfisBase, vinculosBase, obrasBase, 'u1', {}), '');
  });
  global.window = { CZZSupabase: {}, USUARIO_ATUAL: { usuario_id: 'marcos', papel: 'mestre' } };
  check('mestre tem permissão gerenciar-usuarios', app.pode('gerenciar-usuarios'), true);

  console.log('=== D2: Ordem dos perfis, papel por extenso e marcação "você" ===');
  const ordenados = app.ordenarPerfis(perfisBase);
  check('ordem: Mestres, Gestores, Operadores, Consulta e nome em cada grupo',
    ordenados.map(function (p) { return p.usuario_id; }),
    ['dilma', 'marcos', 'alia', 'mia', 'bruno', 'carlos', 'ana', 'ze']);

  const html = app.renderUsuariosHtml(perfisBase, vinculosBase, obrasBase, 'marcos', { expandedId: 'bruno' });
  check('usuário da sessão traz selo "você"',
    html.includes('Marcos <span class="user-self-badge">você</span>'), true);
  check('papéis exibidos por extenso',
    html.includes('>Mestre<') && html.includes('>Gestor<') &&
      html.includes('>Operador<') && html.includes('>Consulta<'), true);
  check('regra de acesso visível em linguagem simples (Nielsen 6)',
    html.includes('Operador e Consulta só veem as obras marcadas. Mestre e Gestor veem todas.'), true);
  check('botão Voltar presente na view',
    html.includes('data-user-action="back"') && html.includes('← Voltar'), true);

  console.log('=== D3: Guardas anti-lockout ===');
  check('bloqueia rebaixar a si mesmo (Mestre da sessão)',
    app.validarTrocaPapel(perfisBase, 'marcos', 'marcos', 'gestor').codigo, 'auto-rebaixamento');
  check('bloqueia remover o último Mestre (mesmo por outra chamada)',
    app.validarTrocaPapel([{ usuario_id: 'marcos', nome: 'Marcos', papel: 'mestre' }], 'outro', 'marcos', 'gestor').codigo,
    'ultimo-mestre');
  check('permite rebaixar outro Mestre quando há mais de um',
    app.validarTrocaPapel(perfisBase, 'marcos', 'dilma', 'gestor').ok, true);
  check('permite promover Gestor para Mestre',
    app.validarTrocaPapel(perfisBase, 'marcos', 'alia', 'mestre').ok, true);
  const htmlUnicoMestre = app.renderUsuariosHtml(
    [{ usuario_id: 'marcos', nome: 'Marcos', papel: 'mestre' }], [], obrasBase, 'dilma', {}
  );
  check('seletor do único Mestre fica desabilitado',
    htmlUnicoMestre.includes('data-user-role-select data-user-id="marcos" disabled'), true);
  const htmlProprioMestre = app.renderUsuariosHtml(perfisBase, [], obrasBase, 'marcos', {});
  check('seletor do próprio Mestre da sessão fica desabilitado',
    htmlProprioMestre.includes('data-user-role-select data-user-id="marcos" disabled'), true);

  console.log('=== D4: Vínculos por projeto (Operador/Consulta vs Mestre/Gestor) ===');
  check('Mestre e Gestor exibem "Acesso a todas as obras"',
    (html.match(/Acesso a todas as obras/g) || []).length, 4);
  check('obras arquivadas ficam fora da lista de vínculos',
    html.includes('Obra Arquivada'), false);
  check('obras ativas aparecem com checkbox para Operador expandido',
    html.includes('data-user-obra-toggle data-user-id="bruno" data-obra-id="obra-1" checked') &&
      html.includes('data-user-obra-toggle data-user-id="bruno" data-obra-id="obra-2"'),
    true);
  delete global.window;

  console.log('=== Integração de UI (D1, D3, D4 e erro de escrita) ===');
  {
    const mockGestor = {
      listarObras: function () { return Promise.resolve(obrasBase); },
      listarPerfis: function () { throw new Error('não deveria listar perfis'); },
      listarVinculos: function () { throw new Error('não deveria listar vínculos'); }
    };
    const uiGestor = setupUi(mockGestor, { usuario_id: 'alia', nome: 'Alia', papel: 'gestor' });
    uiGestor.win.mostrarTelaProjetos();
    await flush();
    check('botão "Usuários" NÃO aparece na Tela de Projetos para Gestor',
      uiGestor.elements['projects-content'].innerHTML.includes('data-project-action="users"'), false);
    uiGestor.win.mostrarTelaUsuarios();
    await flush();
    check('view de usuários NÃO abre nem renderiza para Gestor',
      uiGestor.elements['users-screen'].hidden === true &&
        uiGestor.elements['users-content'].innerHTML === '', true);
  }
  {
    const estadoPerfis = perfisBase.map(function (p) { return Object.assign({}, p); });
    const estadoVinculos = vinculosBase.map(function (v) { return Object.assign({}, v); });
    const ops = [];
    let falharEscrita = false;

    const mockMestre = {
      listarObras: function (status) {
        return Promise.resolve(obrasBase.filter(function (o) { return o.status === status; }));
      },
      listarPerfis: function () {
        return Promise.resolve(estadoPerfis.map(function (p) { return Object.assign({}, p); }));
      },
      listarVinculos: function () {
        return Promise.resolve(estadoVinculos.map(function (v) { return Object.assign({}, v); }));
      },
      atualizarPapel: function (uid, papel) {
        ops.push({ tipo: 'papel', uid: uid, papel: papel });
        if (falharEscrita) return Promise.reject(new Error('Falha RLS ao gravar papel'));
        const alvo = estadoPerfis.find(function (p) { return p.usuario_id === uid; });
        if (alvo) alvo.papel = papel;
        return Promise.resolve(alvo);
      },
      vincularObra: function (uid, oid) {
        ops.push({ tipo: 'vincular', uid: uid, oid: oid });
        if (falharEscrita) return Promise.reject(new Error('Falha de rede ao vincular'));
        estadoVinculos.push({ usuario_id: uid, obra_id: oid });
        return Promise.resolve({ usuario_id: uid, obra_id: oid });
      },
      desvincularObra: function (uid, oid) {
        ops.push({ tipo: 'desvincular', uid: uid, oid: oid });
        if (falharEscrita) return Promise.reject(new Error('Falha de rede ao desvincular'));
        const idx = estadoVinculos.findIndex(function (v) { return v.usuario_id === uid && v.obra_id === oid; });
        if (idx >= 0) estadoVinculos.splice(idx, 1);
        return Promise.resolve(true);
      }
    };

    const ui = setupUi(mockMestre, { usuario_id: 'marcos', nome: 'Marcos', papel: 'mestre' });
    ui.win.mostrarTelaProjetos();
    await flush();
    check('botão "Usuários" aparece na Tela de Projetos para Mestre',
      ui.elements['projects-content'].innerHTML.includes('data-project-action="users"') &&
        ui.elements['projects-content'].innerHTML.includes('>Usuários<'), true);

    ui.elements['projects-content'].dispatch('click', {
      target: {
        closest: function (sel) {
          if (sel !== '[data-project-action]') return null;
          return {
            getAttribute: function (attr) {
              return attr === 'data-project-action' ? 'users' : null;
            }
          };
        }
      }
    });
    await flush();
    check('clicar em "Usuários" abre a view administrativa e esconde Projetos',
      ui.elements['users-screen'].hidden === false &&
        ui.elements['projects-screen'].hidden === true, true);

    // Tentativa de auto-rebaixamento via evento direto é bloqueada sem chamar o banco
    ui.elements['users-content'].dispatch('change', {
      target: {
        value: 'gestor',
        getAttribute: function (attr) {
          if (attr === 'data-user-role-select') return '';
          if (attr === 'data-user-id') return 'marcos';
          return null;
        }
      }
    });
    await flush();
    check('guarda D3 bloqueia auto-rebaixamento no evento e não chama atualizarPapel',
      ops.length === 0 &&
        ui.elements['users-content'].innerHTML.includes('Você não pode remover o próprio papel de Mestre.'),
      true);

    // Expandir obras de Operador
    ui.elements['users-content'].dispatch('click', {
      target: {
        closest: function (sel) {
          if (sel !== '[data-user-action]') return null;
          return {
            getAttribute: function (attr) {
              if (attr === 'data-user-action') return 'toggle-obras';
              if (attr === 'data-user-id') return 'bruno';
              return null;
            }
          };
        }
      }
    });
    await flush();

    // Tentar vincular obra para Mestre (deve ser ignorado)
    ui.elements['users-content'].dispatch('change', {
      target: {
        checked: true,
        getAttribute: function (attr) {
          if (attr === 'data-user-obra-toggle') return '';
          if (attr === 'data-user-id') return 'marcos';
          if (attr === 'data-obra-id') return 'obra-2';
          return null;
        }
      }
    });
    await flush();
    check('Mestre/Gestor nunca geram vínculo em usuarios_obras',
      ops.length, 0);

    // Marcar vínculo para Operador (insert)
    ui.elements['users-content'].dispatch('change', {
      target: {
        checked: true,
        getAttribute: function (attr) {
          if (attr === 'data-user-obra-toggle') return '';
          if (attr === 'data-user-id') return 'bruno';
          if (attr === 'data-obra-id') return 'obra-2';
          return null;
        }
      }
    });
    await flush();
    check('marcar vínculo de Operador gera insert correto e relê do banco',
      ops[0] && ops[0].tipo === 'vincular' && ops[0].uid === 'bruno' && ops[0].oid === 'obra-2' &&
        ui.elements['users-content'].innerHTML.includes('data-user-id="bruno" data-obra-id="obra-2" checked'),
      true);

    // Desmarcar vínculo para Operador (delete)
    ui.elements['users-content'].dispatch('change', {
      target: {
        checked: false,
        getAttribute: function (attr) {
          if (attr === 'data-user-obra-toggle') return '';
          if (attr === 'data-user-id') return 'bruno';
          if (attr === 'data-obra-id') return 'obra-1';
          return null;
        }
      }
    });
    await flush();
    check('desmarcar vínculo de Operador gera delete correto e relê do banco',
      ops[1] && ops[1].tipo === 'desvincular' && ops[1].uid === 'bruno' && ops[1].oid === 'obra-1' &&
        !ui.elements['users-content'].innerHTML.includes('data-user-id="bruno" data-obra-id="obra-1" checked'),
      true);

    // Erro de escrita em vínculo NÃO altera o estado exibido
    falharEscrita = true;
    ui.elements['users-content'].dispatch('change', {
      target: {
        checked: false,
        getAttribute: function (attr) {
          if (attr === 'data-user-obra-toggle') return '';
          if (attr === 'data-user-id') return 'bruno';
          if (attr === 'data-obra-id') return 'obra-2';
          return null;
        }
      }
    });
    await flush();
    check('erro ao desvincular mantém checkbox marcado e exibe erro',
      ui.elements['users-content'].innerHTML.includes('Falha de rede ao desvincular') &&
        ui.elements['users-content'].innerHTML.includes('data-user-id="bruno" data-obra-id="obra-2" checked'),
      true);

    // Troca de papel exige confirmação explícita e erro NÃO altera o papel exibido
    ui.elements['users-content'].dispatch('change', {
      target: {
        value: 'operador',
        getAttribute: function (attr) {
          if (attr === 'data-user-role-select') return '';
          if (attr === 'data-user-id') return 'alia';
          return null;
        }
      }
    });
    await flush();
    check('troca de papel abre confirmação explícita sem gravar antes',
      ops.length === 3 &&
        ui.elements['users-content'].innerHTML.includes('Confirmar alteração') &&
        ui.elements['users-content'].innerHTML.includes('data-user-action="confirm-role"'),
      true);

    ui.elements['users-content'].dispatch('click', {
      target: {
        closest: function (sel) {
          if (sel !== '[data-user-action]') return null;
          return {
            getAttribute: function (attr) {
              if (attr === 'data-user-action') return 'confirm-role';
              if (attr === 'data-user-id') return 'alia';
              return null;
            }
          };
        }
      }
    });
    await flush();
    check('erro ao gravar papel mostra mensagem clara e mantém papel original',
      ui.elements['users-content'].innerHTML.includes('Falha RLS ao gravar papel') &&
        ui.elements['users-content'].innerHTML.includes('<option value="gestor" selected>Gestor</option>'),
      true);

    // Sucesso ao gravar papel relê do banco e fecha confirmação
    falharEscrita = false;
    ui.elements['users-content'].dispatch('change', {
      target: {
        value: 'operador',
        getAttribute: function (attr) {
          if (attr === 'data-user-role-select') return '';
          if (attr === 'data-user-id') return 'alia';
          return null;
        }
      }
    });
    ui.elements['users-content'].dispatch('click', {
      target: {
        closest: function (sel) {
          if (sel !== '[data-user-action]') return null;
          return {
            getAttribute: function (attr) {
              if (attr === 'data-user-action') return 'confirm-role';
              if (attr === 'data-user-id') return 'alia';
              return null;
            }
          };
        }
      }
    });
    await flush();
    check('sucesso ao gravar papel atualiza estado a partir do banco',
      ops.some(function (o) { return o.tipo === 'papel' && o.uid === 'alia' && o.papel === 'operador'; }) &&
        ui.elements['users-content'].innerHTML.includes('Papel atualizado.'),
      true);

    // Voltar retorna para a Tela de Projetos
    ui.elements['users-content'].dispatch('click', {
      target: {
        closest: function (sel) {
          if (sel !== '[data-user-action]') return null;
          return {
            getAttribute: function (attr) {
              return attr === 'data-user-action' ? 'back' : null;
            }
          };
        }
      }
    });
    await flush();
    check('botão Voltar retorna à Tela de Projetos e esconde Usuários',
      ui.elements['projects-screen'].hidden === false &&
        ui.elements['users-screen'].hidden === true, true);
  }

  console.log('=== D7 e D8: Estrutura, cache e CI ===');
  check('index.html contém seção #users-screen e #users-content',
    htmlSource.includes('id="users-screen"') && htmlSource.includes('id="users-content"'), true);
  check('sw.js preserva sufixos anteriores e adiciona 20261228-usuarios',
    swSource.includes('20261228-fusao-curva-20261228-usuarios'), true);
  check('CI registra test/test-usuarios.js',
    ciSource.includes('node test/test-usuarios.js'), true);

  console.log('\nTODOS OS TESTES PASSARAM (' + checks + ' verificacoes)');
}

run().catch(function (err) {
  console.error(err.stack || err);
  process.exitCode = 1;
});
