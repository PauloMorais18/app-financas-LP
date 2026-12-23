-- Recebimentos parciais de pedidos (migração idempotente).
-- Cada recebimento parcial é um ganho em public.transactions ligado ao pedido
-- por partial_order_id, por isso entra nos totalizadores do dashboard.
-- O ganho automático do pedido pago passa a lançar somente o saldo restante.
begin;

alter table public.transactions
  add column if not exists partial_order_id uuid references public.orders(id) on delete cascade;
create index if not exists transactions_partial_order_idx
  on public.transactions(partial_order_id) where partial_order_id is not null;

create or replace function public.sync_order_income(target_order uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders;
  received numeric(14,2);
  remaining numeric(14,2);
begin
  select * into o from public.orders where id = target_order;
  if o.id is null then return; end if;

  select coalesce(sum(value), 0) into received
  from public.transactions
  where partial_order_id = o.id and status = 'paid';

  remaining := o.value - received;

  if (o.paid or o.status = 'delivered') and remaining > 0 then
    insert into public.transactions (
      user_id, group_id, source_id, client_id, product_id, order_id,
      date, description, category, type, value, payment_method,
      status, observation, recurring
    )
    values (
      o.user_id, o.group_id, o.source_id, o.client_id, o.product_id, o.id,
      current_date, o.title, 'Pedidos', 'income', remaining, 'Não informado',
      'paid',
      case when received > 0 then 'Saldo restante do pedido (descontados os recebimentos parciais).'
           else 'Ganho gerado automaticamente pelo pedido.' end,
      false
    )
    on conflict (order_id) where order_id is not null
    do update set
      user_id = excluded.user_id,
      group_id = excluded.group_id,
      source_id = excluded.source_id,
      client_id = excluded.client_id,
      product_id = excluded.product_id,
      description = excluded.description,
      value = excluded.value,
      status = 'paid',
      observation = excluded.observation,
      updated_at = now();
  else
    delete from public.transactions where order_id = o.id;
  end if;
end;
$$;

create or replace function public.sync_paid_order_income()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.sync_order_income(new.id);
  return null;
end;
$$;

create or replace function public.sync_partial_order_income()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.partial_order_id is not null then
    perform public.sync_order_income(old.partial_order_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.partial_order_id is not null
     and (tg_op = 'INSERT' or new.partial_order_id is distinct from old.partial_order_id or new.value is distinct from old.value or new.status is distinct from old.status) then
    perform public.sync_order_income(new.partial_order_id);
  end if;
  return null;
end;
$$;

drop trigger if exists sync_partial_order_income_after_write on public.transactions;
create trigger sync_partial_order_income_after_write
after insert or update or delete on public.transactions
for each row execute function public.sync_partial_order_income();

commit;
