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
        var data = null;
        if (text) {
          try {
            data = JSON.parse(text);
          } catch (err) {
            throw new Error('Resposta inválida do Supabase.');
          }
        }
        if (!response.ok) {
          var error = new Error(data && (data.msg || data.message || data.error_description ||
            data.error) || 'Falha na solicitação ao Supabase.');
          error.status = response.status;
          throw error;
        }
        return data;
      });
    }).catch(function (err) {
      if (err && err.status) throw err;
      if (err instanceof Error && err.message) throw err;
      throw new Error('Falha de rede ao comunicar com o Supabase.');
    });
  }

  function authHeaders() {
    return { apikey: apiKey, 'Content-Type': 'application/json' };
  }

  function remoteHeaders(session) {
    return {
      apikey: apiKey,
      Authorization: 'Bearer ' + session.access_token,
      'Content-Type': 'application/json',
      Accept: 'application/json'
    };
  }

  function authorizedSession() {
    return sessaoAtual().then(function (session) {
      if (!session || !session.access_token) {
        throw new Error('Sessão remota não disponível.');
      }
      return session;
    });
  }

  function generateObraId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return 'obra-' + global.crypto.randomUUID();
    }
    return 'obra-' + Date.now().toString(36) + '-' +
      Math.random().toString(36).slice(2, 12);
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
    listarPerfis: function () {
      return authorizedSession().then(function (session) {
        var url = baseUrl + '/rest/v1/perfis?select=usuario_id,nome,papel';
        return request(url, {
          method: 'GET',
          headers: remoteHeaders(session)
        }).then(function (rows) {
          if (!Array.isArray(rows)) {
            throw new Error('Resposta inválida ao listar usuários.');
          }
          return rows.map(function (row) {
            return {
              usuario_id: row.usuario_id,
              nome: row.nome,
              papel: row.papel
            };
          });
        });
      });
    },
    atualizarPapel: function (usuarioId, papel) {
      return authorizedSession().then(function (session) {
        var id = String(usuarioId || '').trim();
        var allowed = ['mestre', 'gestor', 'operador', 'consulta'];
        if (!id) throw new Error('Usuário não informado.');
        if (allowed.indexOf(papel) === -1) throw new Error('Papel inválido.');
        var headers = remoteHeaders(session);
        headers.Prefer = 'return=representation';
        var url = baseUrl + '/rest/v1/perfis?usuario_id=eq.' + encodeURIComponent(id);
        return request(url, {
          method: 'PATCH',
          headers: headers,
          body: JSON.stringify({ papel: papel })
        }).then(function (rows) {
          if (Array.isArray(rows)) {
            if (!rows.length) {
              throw new Error('Não foi possível atualizar o papel (nenhum registro alterado).');
            }
            return rows[0];
          }
          return rows;
        });
      });
    },
    listarVinculos: function () {
      return authorizedSession().then(function (session) {
        var url = baseUrl + '/rest/v1/usuarios_obras?select=usuario_id,obra_id';
        return request(url, {
          method: 'GET',
          headers: remoteHeaders(session)
        }).then(function (rows) {
          if (!Array.isArray(rows)) {
            throw new Error('Resposta inválida ao listar vínculos.');
          }
          return rows;
        });
      });
    },
    vincularObra: function (usuarioId, obraId) {
      return authorizedSession().then(function (session) {
        var uid = String(usuarioId || '').trim();
        var oid = String(obraId || '').trim();
        if (!uid || !oid) throw new Error('Usuário ou obra não informados.');
        var headers = remoteHeaders(session);
        headers.Prefer = 'return=representation';
        return request(baseUrl + '/rest/v1/usuarios_obras', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({ usuario_id: uid, obra_id: oid })
        }).then(function (rows) {
          if (Array.isArray(rows)) return rows[0] || { usuario_id: uid, obra_id: oid };
          return rows || { usuario_id: uid, obra_id: oid };
        });
      });
    },
    desvincularObra: function (usuarioId, obraId) {
      return authorizedSession().then(function (session) {
        var uid = String(usuarioId || '').trim();
        var oid = String(obraId || '').trim();
        if (!uid || !oid) throw new Error('Usuário ou obra não informados.');
        var url = baseUrl + '/rest/v1/usuarios_obras?usuario_id=eq.' +
          encodeURIComponent(uid) + '&obra_id=eq.' + encodeURIComponent(oid);
        return request(url, {
          method: 'DELETE',
          headers: remoteHeaders(session)
        }).then(function () { return true; });
      });
    },
    listarObras: function (status) {
      return sessaoAtual().then(function (session) {
        if (!session || !session.access_token) {
          throw new Error('Sessão remota não disponível.');
        }
        var url = baseUrl + '/rest/v1/obras?status=eq.' +
          encodeURIComponent(String(status || '')) + '&order=atualizado_em.desc';
        return request(url, {
          method: 'GET',
          headers: {
            apikey: apiKey,
            Authorization: 'Bearer ' + session.access_token,
            Accept: 'application/json'
          }
        }).then(function (rows) {
          if (!Array.isArray(rows)) {
            throw new Error('Resposta inválida ao listar projetos.');
          }
          return rows;
        });
      });
    },
    criarObra: function (obra) {
      return sessaoAtual().then(function (session) {
        if (!session || !session.access_token) {
          throw new Error('Sessão remota não disponível.');
        }
        return global.CZZSupabase.perfil().then(function (profile) {
          if (!profile || !profile.usuario_id) {
            throw new Error('Perfil do usuário não encontrado.');
          }
          var payload = Object.assign({}, obra || {});
          payload.id = payload.id || generateObraId();
          payload.status = payload.status || 'ativa';
          payload.criado_por = profile.usuario_id;
          delete payload.editado_por;
          return request(baseUrl + '/rest/v1/obras', {
            method: 'POST',
            headers: {
              apikey: apiKey,
              Authorization: 'Bearer ' + session.access_token,
              'Content-Type': 'application/json',
              Prefer: 'return=representation'
            },
            body: JSON.stringify(payload)
          }).then(function (rows) {
            if (Array.isArray(rows)) return rows[0] || payload;
            return rows || payload;
          });
        });
      });
    },
    atualizarObra: function (id, campos) {
      return sessaoAtual().then(function (session) {
        if (!session || !session.access_token) {
          throw new Error('Sessão remota não disponível.');
        }
        return global.CZZSupabase.perfil().then(function (profile) {
          if (!profile || !profile.usuario_id) {
            throw new Error('Perfil do usuário não encontrado.');
          }
          var payload = Object.assign({}, campos || {});
          payload.editado_por = profile.usuario_id;
          var url = baseUrl + '/rest/v1/obras?id=eq.' + encodeURIComponent(String(id));
          return request(url, {
            method: 'PATCH',
            headers: {
              apikey: apiKey,
              Authorization: 'Bearer ' + session.access_token,
              'Content-Type': 'application/json',
              Prefer: 'return=representation'
            },
            body: JSON.stringify(payload)
          }).then(function (rows) {
            if (Array.isArray(rows)) return rows[0] || null;
            return rows;
          });
        });
      });
    },
    baixarObraCompleta: function (obraId) {
      return authorizedSession().then(function (session) {
        var id = encodeURIComponent(String(obraId));
        var tables = ['obra_semanas', 'obra_dias', 'obra_itens', 'obra_registros', 'cronogramas'];
        return Promise.all(tables.map(function (table) {
          var url = baseUrl + '/rest/v1/' + table + '?obra_id=eq.' + id +
            '&order=atualizado_em.desc';
          if (table === 'obra_semanas') {
            url = baseUrl + '/rest/v1/obra_semanas?obra_id=eq.' + id;
          } else if (table === 'obra_dias') {
            url = baseUrl + '/rest/v1/obra_dias?obra_id=eq.' + id;
          } else if (table === 'obra_itens') {
            url = baseUrl + '/rest/v1/obra_itens?obra_id=eq.' + id;
          } else if (table === 'obra_registros') {
            url = baseUrl + '/rest/v1/obra_registros?obra_id=eq.' + id;
          } else {
            url = baseUrl + '/rest/v1/cronogramas?obra_id=eq.' + id;
          }
          return request(url, {
            method: 'GET',
            headers: remoteHeaders(session)
          }).then(function (rows) {
            if (!Array.isArray(rows)) throw new Error('Resposta inválida ao baixar a obra.');
            return rows;
          });
        })).then(function (groups) {
          return {
            obra_semanas: groups[0],
            obra_dias: groups[1],
            obra_itens: groups[2],
            obra_registros: groups[3],
            cronogramas: groups[4]
          };
        });
      });
    },
    baixarObra: function (obraId) {
      return global.CZZSupabase.baixarObraCompleta(obraId);
    },
    upsertRegistro: function (tabela, payload) {
      return authorizedSession().then(function (session) {
        return global.CZZSupabase.perfil().then(function (profile) {
          if (!profile || !profile.usuario_id) {
            throw new Error('Perfil do usuário não encontrado.');
          }
          var body = Object.assign({}, payload || {});
          body.editado_por = profile.usuario_id;
          if (!Object.prototype.hasOwnProperty.call(body, 'criado_por')) {
            body.criado_por = profile.usuario_id;
          }
          var allowed = ['obra_semanas', 'obra_dias', 'obra_itens', 'obra_registros', 'cronogramas'];
          if (allowed.indexOf(tabela) === -1) {
            throw new Error('Tipo de registro não suportado.');
          }
          var conflict = {
            obra_semanas: 'obra_id,semana',
            obra_dias: 'obra_id,data',
            obra_itens: 'id',
            obra_registros: 'obra_id',
            cronogramas: 'obra_id'
          }[tabela];
          var headers = remoteHeaders(session);
          headers.Prefer = 'resolution=merge-duplicates';
          var url = baseUrl + '/rest/v1/' + tabela +
            '?on_conflict=' + encodeURIComponent(conflict);
          return request(url, {
            method: 'POST',
            headers: headers,
            body: JSON.stringify(body)
          });
        });
      });
    },
    excluirRegistro: function (tabela, chave) {
      return authorizedSession().then(function (session) {
        var allowed = ['obra_semanas', 'obra_dias', 'obra_itens', 'obra_registros', 'cronogramas'];
        if (allowed.indexOf(tabela) === -1) {
          throw new Error('Tipo de registro não suportado.');
        }
        chave = chave || {};
        var allowedKeys = ['obra_id', 'semana', 'data', 'id'];
        var query = [];
        Object.keys(chave).forEach(function (key) {
          if (allowedKeys.indexOf(key) !== -1) {
            query.push(key + '=eq.' + encodeURIComponent(String(chave[key])));
          }
        });
        if (!query.length) throw new Error('Chave de exclusão não informada.');
        return request(baseUrl + '/rest/v1/' + tabela + '?' + query.join('&'), {
          method: 'DELETE',
          headers: remoteHeaders(session)
        }).then(function () { return true; });
      });
    },
    gerarObraId: generateObraId,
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
