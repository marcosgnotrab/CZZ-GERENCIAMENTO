/* Cliente REST mínimo do Supabase Auth e PostgREST, sem dependências. */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'czz-gestao-sessao-remota';
  var config = global.CZZ_GESTAO_CONFIG || {};
  var baseUrl = String(config.SUPABASE_URL || '').replace(/\/+$/, '');
  var apiKey = String(config.SUPABASE_ANON_KEY || '');

  if (!baseUrl || !apiKey) {
    global.CZZSupabase = null;
    return;
  }

  function clearSession() {
    global.localStorage.removeItem(STORAGE_KEY);
  }

  function saveSession(session) {
    var saved = Object.assign({}, session);
    if (!saved.expires_at && saved.expires_in) {
      saved.expires_at = Math.floor(Date.now() / 1000) + Number(saved.expires_in);
    }
    global.localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    return saved;
  }

  function readSession() {
    var raw = global.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch (err) {
      clearSession();
      return null;
    }
  }

  function request(url, options) {
    return global.fetch(url, options).then(function (response) {
      return response.text().then(function (text) {
        var data = text ? JSON.parse(text) : null;
        if (!response.ok) {
          var error = new Error(data && (data.msg || data.message || data.error_description ||
            data.error) || 'Falha na solicitação ao Supabase.');
          error.status = response.status;
          throw error;
        }
        return data;
      });
    });
  }

  function authHeaders() {
    return { apikey: apiKey, 'Content-Type': 'application/json' };
  }

  function refreshSession(session) {
    if (!session.refresh_token) {
      clearSession();
      return Promise.resolve(null);
    }
    return request(baseUrl + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ refresh_token: session.refresh_token })
    }).then(function (fresh) {
      return saveSession(fresh);
    }).catch(function () {
      clearSession();
      return null;
    });
  }

  function sessaoAtual() {
    var session = readSession();
    if (!session) return Promise.resolve(null);
    if (session.expires_at !== undefined && session.expires_at !== null &&
        Number(session.expires_at) <= Math.floor(Date.now() / 1000)) {
      return refreshSession(session);
    }
    return Promise.resolve(session);
  }

  global.CZZSupabase = {
    entrar: function (email, senha) {
      return request(baseUrl + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ email: email, password: senha })
      }).then(function (session) {
        return saveSession(session);
      });
    },
    sessaoAtual: sessaoAtual,
    perfil: function () {
      return sessaoAtual().then(function (session) {
        if (!session || !session.user || !session.user.id) return null;
        var query = '?auth_user_id=eq.' + encodeURIComponent(session.user.id) +
          '&select=usuario_id,nome,papel';
        return request(baseUrl + '/rest/v1/perfis' + query, {
          method: 'GET',
          headers: {
            apikey: apiKey,
            Authorization: 'Bearer ' + session.access_token,
            Accept: 'application/json'
          }
        }).then(function (rows) {
          if (!Array.isArray(rows) || !rows.length) return null;
          return {
            usuario_id: rows[0].usuario_id,
            nome: rows[0].nome,
            papel: rows[0].papel
          };
        });
      });
    },
    sair: function () {
      return sessaoAtual().then(function (session) {
        if (!session || !session.access_token) return null;
        return global.fetch(baseUrl + '/auth/v1/logout', {
          method: 'POST',
          headers: {
            apikey: apiKey,
            Authorization: 'Bearer ' + session.access_token
          }
        }).catch(function () { return null; });
      }).then(function () {
        clearSession();
      }, function () {
        clearSession();
      });
    }
  };
})(window);
