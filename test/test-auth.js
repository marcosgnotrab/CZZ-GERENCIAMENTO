/* Testes do cliente REST do Supabase Auth e da matriz de permissoes. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const app = require(path.join(__dirname, '..', 'app.js'));
const clientSource = fs.readFileSync(path.join(__dirname, '..', 'supabase-client.js'), 'utf8');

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
function setup(options) {
  options = options || {};
  const win = {
    CZZ_GESTAO_CONFIG: options.config === undefined
      ? { SUPABASE_URL: 'https://example.supabase.co/', SUPABASE_ANON_KEY: 'public-key' }
      : options.config,
    localStorage: options.storage || storage(),
    fetch: options.fetch || function () { throw new Error('fetch inesperado'); }
  };
  vm.runInNewContext(clientSource, { window: win, Promise: Promise, Object: Object, JSON: JSON, Date: Date });
  return { api: win.CZZSupabase, storage: win.localStorage };
}
function savedSession(ctx, expiresAt) {
  ctx.storage.setItem('czz-gestao-sessao-remota', JSON.stringify({
    access_token: 'access-original',
    refresh_token: 'refresh-original',
    expires_at: expiresAt === undefined ? Math.floor(Date.now() / 1000) + 3600 : expiresAt,
    user: { id: 'user-123' }
  }));
}

async function run() {
  console.log('=== Cliente REST ===');
  check('sem configuracao, cliente nulo', setup({ config: {} }).api, null);
  {
    const calls = [];
    const ctx = setup({ fetch: function (url, options) {
      calls.push({ url: url, options: options });
      return Promise.resolve(response({
        access_token: 'access-login', refresh_token: 'refresh-login',
        expires_in: 3600, user: { id: 'user-123' }
      }));
    } });
    const result = await ctx.api.entrar('ana@example.com', 'senha');
    check('login: endpoint password grant',
      calls[0].url, 'https://example.supabase.co/auth/v1/token?grant_type=password');
    check('login: metodo POST', calls[0].options.method, 'POST');
    check('login: envia chave publica no apikey',
      calls[0].options.headers.apikey, 'public-key');
    check('login: envia e-mail e senha',
      JSON.parse(calls[0].options.body), { email: 'ana@example.com', password: 'senha' });
    check('login: persiste access token',
      JSON.parse(ctx.storage.getItem('czz-gestao-sessao-remota')).access_token, 'access-login');
    check('login: retorna sessao', result.refresh_token, 'refresh-login');
  }
  {
    const ctx = setup({ fetch: function () { return Promise.resolve(response({ msg: 'invalid' }, 400)); } });
    let rejected = false;
    try { await ctx.api.entrar('ana@example.com', 'errada'); } catch (err) {
      rejected = err.status === 400;
    }
    check('login recusado rejeita erro HTTP', rejected, true);
    check('login recusado nao persiste sessao',
      ctx.storage.getItem('czz-gestao-sessao-remota'), null);
  }
  {
    const calls = [];
    const ctx = setup({ fetch: function (url) { calls.push(url); } });
    savedSession(ctx);
    const current = await ctx.api.sessaoAtual();
    check('restaura sessao valida do localStorage', current.access_token, 'access-original');
    check('sessao valida nao renova token', calls.length, 0);
  }
  {
    const calls = [];
    const ctx = setup({ fetch: function (url, options) {
      calls.push({ url: url, options: options });
      if (url.indexOf('grant_type=refresh_token') !== -1) {
        return Promise.resolve(response({
          access_token: 'access-refreshed', refresh_token: 'refresh-refreshed',
          expires_in: 3600, user: { id: 'user-123' }
        }));
      }
      return Promise.resolve(response([{ usuario_id: 'p-1', nome: 'Ana Souza', papel: 'gestor' }]));
    } });
    savedSession(ctx, 0);
    const current = await ctx.api.sessaoAtual();
    check('sessao expirada renova uma vez',
      calls.filter(function (call) { return call.url.indexOf('grant_type=refresh_token') !== -1; }).length, 1);
    check('refresh envia refresh token',
      JSON.parse(calls[0].options.body), { refresh_token: 'refresh-original' });
    check('refresh persiste novo access token',
      JSON.parse(ctx.storage.getItem('czz-gestao-sessao-remota')).access_token, 'access-refreshed');
    check('refresh retorna novo access token', current.access_token, 'access-refreshed');
    const profile = await ctx.api.perfil();
    check('perfil filtra pelo uid da sessao',
      calls[1].url, 'https://example.supabase.co/rest/v1/perfis?auth_user_id=eq.user-123&select=usuario_id,nome,papel');
    check('perfil usa access token no bearer',
      calls[1].options.headers.Authorization, 'Bearer access-refreshed');
    check('perfil encontrado retorna os campos definidos',
      JSON.parse(JSON.stringify(profile)),
      { usuario_id: 'p-1', nome: 'Ana Souza', papel: 'gestor' });
  }
  {
    const ctx = setup({ fetch: function () { return Promise.resolve(response([])); } });
    savedSession(ctx);
    check('perfil ausente retorna null', await ctx.api.perfil(), null);
  }
  {
    const calls = [];
    const ctx = setup({ fetch: function (url, options) {
      calls.push({ url: url, options: options });
      return Promise.resolve(response(null));
    } });
    savedSession(ctx);
    await ctx.api.sair();
    check('logout chama endpoint remoto',
      calls[0].url, 'https://example.supabase.co/auth/v1/logout');
    check('logout usa access token no bearer',
      calls[0].options.headers.Authorization, 'Bearer access-original');
    check('logout limpa sessao local', ctx.storage.getItem('czz-gestao-sessao-remota'), null);
  }
  {
    const ctx = setup({ fetch: function () { return Promise.reject(new Error('offline')); } });
    savedSession(ctx);
    await ctx.api.sair();
    check('logout best effort limpa local sem rede',
      ctx.storage.getItem('czz-gestao-sessao-remota'), null);
  }
  {
    const ctx = setup({ fetch: function () { return Promise.reject(new Error('offline')); } });
    savedSession(ctx, 0);
    check('refresh falho limpa sessao e retorna null', await ctx.api.sessaoAtual(), null);
    check('refresh falho remove valor persistido',
      ctx.storage.getItem('czz-gestao-sessao-remota'), null);
  }

  console.log('=== Matriz pode(acao) ===');
  const roles = ['mestre', 'gestor', 'operador', 'consulta'];
  const actionsByRole = {
    mestre: ['gerenciar-usuarios', 'excluir-consolidado', 'criar-obra', 'editar-obra',
      'arquivar', 'restaurar', 'importar-cronograma', 'lancar-rdo', 'editar-semana', 'ver'],
    gestor: ['criar-obra', 'editar-obra', 'arquivar', 'restaurar', 'importar-cronograma',
      'lancar-rdo', 'editar-semana', 'ver'],
    operador: ['lancar-rdo', 'editar-semana', 'ver'],
    consulta: ['ver']
  };
  const allActions = [
    'gerenciar-usuarios', 'excluir-consolidado', 'criar-obra', 'editar-obra',
    'arquivar', 'restaurar', 'importar-cronograma', 'lancar-rdo', 'editar-semana', 'ver'
  ];
  global.window = { CZZSupabase: {} };
  roles.forEach(function (role) {
    global.window.USUARIO_ATUAL = { papel: role };
    allActions.forEach(function (action) {
      check(role + ' pode ' + action, app.pode(action), actionsByRole[role].indexOf(action) !== -1);
    });
  });
  check('acao desconhecida negada remotamente', app.pode('nao-existe'), false);
  global.window.USUARIO_ATUAL = null;
  check('sem perfil nega acao remotamente', app.pode('ver'), false);
  global.window.CZZSupabase = null;
  allActions.concat(['nao-existe']).forEach(function (action) {
    check('modo local permite ' + action, app.pode(action), true);
  });
  delete global.window;

  console.log('\nTODOS OS TESTES PASSARAM (' + checks + ' verificacoes)');
}

run().catch(function (err) {
  console.error(err.stack || err);
  process.exitCode = 1;
});
