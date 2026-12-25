/* Segurança: somente a chave pública do Supabase pode ficar no front-end.
 * Nunca inclua service_role, sb_secret ou qualquer outra chave secreta.
 * Sem configuração válida, o app continua no modo local.
 */
window.CZZ_GESTAO_CONFIG = {
  SUPABASE_URL: 'https://ehsvyihzndmasubadzkk.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_tV1w2LqnfpW0Xe2SkPaD2g_dENxFWYR'
};
