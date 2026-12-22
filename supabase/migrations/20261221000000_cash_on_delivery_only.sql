create or replace function public.require_cash_on_delivery_for_new_orders()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.payment_method is distinct from 'cod' then
    raise exception 'Cash on delivery is the only payment method available';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_cash_on_delivery_only on public.orders;
create trigger orders_cash_on_delivery_only
before insert on public.orders
for each row execute function public.require_cash_on_delivery_for_new_orders();
