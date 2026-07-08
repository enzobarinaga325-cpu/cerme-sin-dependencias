-- Cerme Delivery: schema completo (consolidado de las 12 migraciones del proyecto viejo,
-- ya con todos los fixes aplicados). Pegar y ejecutar entero en el SQL Editor de Supabase.

create extension if not exists pgcrypto;

-- =========== ROLES ===========
create type public.app_role as enum ('admin', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique(user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "user_roles_self_read" on public.user_roles for select to authenticated using (auth.uid() = user_id);

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.user_roles where user_id = _user_id and role = _role) $$;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, anon;

-- Auto-promueve a admin al mail del dueño apenas se cree su cuenta (Auth → Users → Add user).
-- CAMBIAR el mail acá si el admin es otra persona.
create or replace function public.handle_new_user_role()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email = 'barderos2811@gmail.com' then
    insert into public.user_roles (user_id, role) values (new.id, 'admin')
    on conflict do nothing;
  end if;
  return new;
end; $$;
revoke execute on function public.handle_new_user_role() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user_role();

-- =========== PRODUCTS ===========
create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default 'Otros',
  price numeric not null default 0 check (price >= 0),
  cost_price numeric not null default 0,
  stock int not null default 0 check (stock >= 0),
  max_stock int not null default 1 check (max_stock >= 1),
  icon text default '🥤',
  image text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant all on public.products to service_role;
grant insert, update, delete on public.products to authenticated;
-- Lectura pública de todo MENOS cost_price (el margen no es dato público).
grant select (id, name, category, price, stock, max_stock, icon, image, active, created_at, updated_at) on public.products to anon;
grant select on public.products to authenticated;
alter table public.products enable row level security;
create policy "products_public_read" on public.products for select using (active);
create policy "products_admin_all" on public.products for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

-- =========== SETTINGS (fila única id=1) ===========
create table public.settings (
  id int primary key check (id = 1),
  shipping_cost numeric not null default 0,
  socials jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
grant select on public.settings to anon, authenticated;
grant insert, update on public.settings to authenticated;
grant all on public.settings to service_role;
alter table public.settings enable row level security;
create policy "settings_public_read" on public.settings for select using (true);
create policy "settings_admin_write" on public.settings for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));
insert into public.settings (id, shipping_cost, socials) values (1, 0, '{}'::jsonb);

-- =========== PROMO COMPONENTS ===========
create table public.promo_components (
  id uuid not null default gen_random_uuid() primary key,
  promo_id uuid not null references public.products(id) on delete cascade,
  component_id uuid not null references public.products(id) on delete restrict,
  qty integer not null check (qty > 0),
  created_at timestamptz not null default now(),
  unique(promo_id, component_id)
);
grant select on public.promo_components to anon;
grant select, insert, update, delete on public.promo_components to authenticated;
grant all on public.promo_components to service_role;
alter table public.promo_components enable row level security;
create policy "promo_components_public_read" on public.promo_components for select using (true);
create policy "promo_components_admin_write" on public.promo_components for all to authenticated
  using (public.has_role(auth.uid(), 'admin'::app_role)) with check (public.has_role(auth.uid(), 'admin'::app_role));
create index promo_components_promo_id_idx on public.promo_components(promo_id);

-- =========== ORDERS ===========
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  phone text not null,
  address text,
  delivery boolean not null default true,
  items jsonb not null,
  subtotal numeric not null,
  shipping numeric not null default 0,
  total numeric not null,
  status text not null default 'nuevo',
  channel text not null default 'online' check (channel in ('online', 'local')),
  created_at timestamptz not null default now()
);
grant select, update, delete on public.orders to authenticated;
grant all on public.orders to service_role;
alter table public.orders enable row level security;
create policy "orders_admin_read" on public.orders for select to authenticated using (public.has_role(auth.uid(),'admin'));
create policy "orders_admin_write" on public.orders for all to authenticated
  using (public.has_role(auth.uid(),'admin')) with check (public.has_role(auth.uid(),'admin'));

alter publication supabase_realtime add table public.orders;
alter table public.orders replica identity full;

-- Restringe las suscripciones de Realtime al canal de orders a admins únicamente.
alter table realtime.messages enable row level security;
create policy "orders_realtime_admin_only" on realtime.messages for select to authenticated
  using (public.has_role(auth.uid(), 'admin'::public.app_role));

-- =========== place_order RPC (atómico: descuenta stock, calcula envío, inserta el pedido) ===========
-- Incluye el fix de la ambigüedad "qty" (usar promo_components.qty explícito dentro del loop
-- de componentes) y el canal ('online' | 'local') para separar ventas en el Dashboard.
create or replace function public.place_order(
  p_name text, p_phone text, p_address text, p_delivery boolean, p_items jsonb, p_channel text default 'online'
) returns uuid
language plpgsql security definer set search_path to 'public'
as $function$
declare
  it jsonb; pid uuid; qty int; prod public.products%rowtype;
  comp record; cprod public.products%rowtype;
  has_components boolean;
  subtotal numeric := 0; ship numeric := 0; order_id uuid;
  clean_items jsonb := '[]'::jsonb;
begin
  if p_name is null or length(trim(p_name)) = 0 then raise exception 'name required'; end if;
  if p_phone is null or length(trim(p_phone)) = 0 then raise exception 'phone required'; end if;
  if p_delivery and (p_address is null or length(trim(p_address)) = 0) then raise exception 'address required'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'no items'; end if;
  if p_channel not in ('online', 'local') then raise exception 'invalid channel'; end if;

  for it in select * from jsonb_array_elements(p_items) loop
    pid := (it->>'id')::uuid;
    qty := (it->>'qty')::int;
    if qty <= 0 then raise exception 'invalid qty'; end if;
    select * into prod from public.products where id = pid for update;
    if not found then raise exception 'product not found'; end if;

    select exists(select 1 from public.promo_components where promo_id = pid) into has_components;

    if prod.category = 'Promos' or has_components then
      if not has_components then
        raise exception 'promo % has no components configured', prod.name;
      end if;
      -- Descuenta stock de cada componente, NO de la promo en sí.
      for comp in select component_id, promo_components.qty as unit_qty from public.promo_components where promo_id = pid loop
        select * into cprod from public.products where id = comp.component_id for update;
        if not found then raise exception 'component product missing for promo %', prod.name; end if;
        if cprod.stock < comp.unit_qty * qty then
          raise exception 'insufficient stock for component % (needed % have %)', cprod.name, comp.unit_qty * qty, cprod.stock;
        end if;
        update public.products set stock = stock - comp.unit_qty * qty, updated_at = now() where id = comp.component_id;
      end loop;
    else
      if prod.stock < qty then raise exception 'insufficient stock for %', prod.name; end if;
      update public.products set stock = stock - qty, updated_at = now() where id = pid;
    end if;

    subtotal := subtotal + (prod.price * qty);
    clean_items := clean_items || jsonb_build_object(
      'id', pid, 'name', prod.name, 'price', prod.price, 'cost_price', prod.cost_price, 'qty', qty
    );
  end loop;

  if p_delivery then
    select shipping_cost into ship from public.settings where id = 1;
  end if;

  insert into public.orders (customer_name, phone, address, delivery, items, subtotal, shipping, total, channel)
  values (trim(p_name), trim(p_phone), case when p_delivery then trim(p_address) else null end,
          p_delivery, clean_items, subtotal, ship, subtotal + ship, p_channel)
  returning id into order_id;
  return order_id;
end; $function$;

revoke execute on function public.place_order(text, text, text, boolean, jsonb, text) from public;
grant execute on function public.place_order(text, text, text, boolean, jsonb, text) to anon, authenticated;

-- =========== STORAGE (fotos de producto) ===========
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

-- Lectura: el bucket ya es "public" (sirve archivos por URL exacta sin política de SELECT).
-- Escritura: solo admin, verificado vía has_role (SECURITY DEFINER) — nunca un subquery
-- directo contra user_roles, porque `authenticated` no tiene GRANT SELECT sobre esa tabla
-- fuera de su propia fila, y ese subquery devolvería vacío desde el contexto de Storage.
create policy "admin upload product-images" on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images' and public.has_role(auth.uid(), 'admin'));

create policy "admin update product-images" on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images' and public.has_role(auth.uid(), 'admin'))
  with check (bucket_id = 'product-images' and public.has_role(auth.uid(), 'admin'));

create policy "admin delete product-images" on storage.objects for delete
  to authenticated
  using (bucket_id = 'product-images' and public.has_role(auth.uid(), 'admin'));
