# Pendências desta rodada
- [x] Hotéis fase 1: estrutura privada por usuário (RLS conferido), trava de liberação, escolha e salvamento por nome/mapa, testes (tests/hotelSearch.test.ts) e verificação em 360px sem rolagem lateral; sem publicar.
- [x] Hotéis fase 2: funções verify-hotel-site e check-hotel-prices do Kit Alerta de Hotéis enviadas pelo GitHub (deno check OK).
- [ ] Hotéis fase 2: confirmar no ar que as funções foram publicadas (cron deve responder {"skipped":"nao_liberado"}).
- [x] Hotéis passo 1 de 2: cinco arquivos-base criados, sem integrar App.tsx/Index.tsx e sem publicar.
- [x] Hotéis parte 2 de 2: página /hoteis, cabeçalho e ajustes exatos no painel integrados; sem publicar.
- [x] Conferir tipo de route_price_stats existente, sem alterar banco.
- [x] Criar cartões de oferta e links de comparação no cliente.
- [x] Integrar busca prévia, filtros de companhias e primeira busca no formulário.
- [x] Integrar links, cartões e preços por companhia no painel.
- [x] Atualizar textos e conferir layout e compilação.

# Cruzeiros (/cruzeiros)
- [x] Tabelas (navios, saídas, preços, monitorados) com RLS; carga inicial: 8 navios, 269 saídas/escalas, 195 preços com fonte.
- [x] Página: temporada (chega/vai embora), busca Brasil+mundo, filtros rápidos, passageiros/cabines, BUSCAR AGORA, links verificados, monitorar, agrupar/lista.
- [x] Testes (tests/cruzeiros.test.ts) e verificação no celular (390 px) sem rolagem lateral.
- [ ] Robô semanal: atualizar calendário/preços e marcar alvos atingidos.

# Gerência (/gerencia)
- [x] Página só para daniel.abukater@gmail.com: usuários, último acesso, alertas, acessos recentes, excluir, bloquear, enviar nova senha, bloquear e-mail/telefone.
- [x] docs/sql/gerencia_admin.sql aplicado no banco em 01/12/2026 (aprovado pelo Daniel); testado com login simulado.

# Ajustes atuais
- [x] Separar tarifas só de ida de preços válidos para ida e volta; testar e publicar a função.
- [x] Recolher Como funciona e identificar Só ida nas ofertas.
- [x] Exibir aviso e comparadores em alertas verificados sem preços.
- [x] Rodar testes, conferir tela e verificar tipos.

# Reserva SerpApi
- [x] Aplicar controle persistente: tabela api_usage, colunas em flight_alerts e RPC serpapi_reserve conferidas no banco (RLS ativo, sem execução para anon).
- [x] Usar Google Voos somente após Travelpayouts sem preço compatível; bloquear sem RPC disponível.
- [x] Mostrar fonte ao vivo e bloqueio mensal no painel.
- [x] Testar regras (16 testes), conferir função com deno check e republicar; build OK.
- [ ] Validar concorrência/cotas no banco real após ativar a SERPAPI_KEY (estrutura já aplicada).
- [ ] Ativar com SERPAPI_KEY; secret ausente e ferramenta de formulário seguro indisponível nesta sessão.
