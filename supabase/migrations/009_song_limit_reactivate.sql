-- O limite de músicas (Gratuito: 3) também vale ao "reativar" uma linha apagada.
--
-- A regra de criação (`can_add_song`) só conta as músicas não apagadas. Era possível criar linhas já marcadas
-- como apagadas (deleted_at preenchido: não contam) e depois tirar-lhes a marca com um update, que não verificava
-- nada, e assim passar o limite. Agora, quando uma linha passa de apagada a não apagada, a mesma regra é verificada.
-- Os outros updates (abrir uma música, mudar o nome) não mudam: quem tem mais de 3 músicas depois da experiência
-- continua a abri-las. Os ficheiros já estavam limitados no Storage.
--
-- O erro tem o código 42501 (o mesmo de uma regra RLS recusada): o site mostra o aviso de limite do plano.

create or replace function private.check_song_reactivation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- (Só nos pedidos de uma conta: o servidor e o SQL Editor, sem auth.uid(), podem repor uma música à mão.)
  if old.deleted_at is not null and new.deleted_at is null and (select auth.uid()) is not null
     and not private.can_add_song(new.user_id, new.id) then
    raise exception 'songs: song limit reached for this plan' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function private.check_song_reactivation() from public, anon, authenticated;

drop trigger if exists songs_limit_on_reactivate on public.songs;
create trigger songs_limit_on_reactivate before update on public.songs
  for each row execute function private.check_song_reactivation();
