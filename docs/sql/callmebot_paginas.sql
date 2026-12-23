-- Número do robô CallMeBot (Daniel, 23/12/2026): a conferência de 5 em 5 minutos passa a olhar TODAS as páginas
-- oficiais que publicam o número, não só a principal. Cada rodada lê a principal + uma das outras, em rodízio.
-- A leitura e a gravação continuam em callmebot_processar() (20261222100500); aqui muda só o que é pedido.
create or replace function public.callmebot_buscar() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  principal constant text := 'https://www.callmebot.com/blog/free-api-whatsapp-messages/';
  outras constant text[] := array[
    'https://www.callmebot.com/blog/whatsapp-from-php/',
    'https://www.callmebot.com/blog/whatsapp-messages-from-ifttt/',
    'https://www.callmebot.com/blog/whatsapp-text-messages-from-domoticz/',
    'https://www.callmebot.com/blog/free-api-whatsapp-bot/'];
  outra text;
begin
  -- pedidos sem resposta há mais de 1 hora: descarta (e a resposta, se chegou atrasada)
  begin delete from net._http_response where id in (select id from public.callmebot_pedidos where criado_em < now() - interval '1 hour');
  exception when others then null; end;
  delete from public.callmebot_pedidos where criado_em < now() - interval '1 hour';
  -- Rodízio pelo relógio (uma por rodada de 5 min): página fora do ar não trava as outras.
  outra := outras[1 + (floor(extract(epoch from now()) / 300)::bigint % array_length(outras, 1))::int];
  insert into public.callmebot_pedidos (id, url) values (net.http_get(principal, timeout_milliseconds := 20000), principal);
  insert into public.callmebot_pedidos (id, url) values (net.http_get(outra, timeout_milliseconds := 20000), outra);
end $$;
revoke all on function public.callmebot_buscar() from public, anon, authenticated;
