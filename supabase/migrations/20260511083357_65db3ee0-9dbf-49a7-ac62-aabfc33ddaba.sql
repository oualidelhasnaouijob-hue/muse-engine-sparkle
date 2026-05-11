create type public.app_role as enum ('admin', 'moderator', 'user');

create type public.product_category as enum ('Vegetables', 'Fruits', 'Dairy', 'Bakery', 'Pantry');

create type public.measurement_unit as enum ('Kg', 'Liter', 'Piece', 'Pack');

create type public.order_status as enum ('new', 'preparing', 'ready', 'delivering', 'delivered', 'cancelled');

create type public.payment_method as enum ('COD', 'Carnet');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  preferred_language text not null default 'en',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create table public.communes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.neighborhoods (
  id uuid primary key default gen_random_uuid(),
  commune_id uuid not null references public.communes(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (commune_id, name)
);

create table public.vendors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles(id) on delete set null,
  store_name text not null,
  owner_name text,
  phone_number text not null unique,
  neighborhood_id uuid references public.neighborhoods(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cyclists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles(id) on delete set null,
  full_name text not null,
  phone_number text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cyclist_coverage (
  id uuid primary key default gen_random_uuid(),
  cyclist_id uuid not null references public.cyclists(id) on delete cascade,
  neighborhood_id uuid not null references public.neighborhoods(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (cyclist_id, neighborhood_id)
);

create table public.master_products (
  id uuid primary key default gen_random_uuid(),
  product_name text not null unique,
  category public.product_category not null,
  measurement_unit public.measurement_unit not null,
  image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.vendor_products (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  master_product_id uuid not null references public.master_products(id) on delete cascade,
  vendor_price numeric(12,2) not null default 0,
  is_available boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (vendor_id, master_product_id)
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  phone_number text unique,
  full_name text,
  saved_instructions text,
  neighborhood_id uuid references public.neighborhoods(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid not null references public.profiles(id) on delete cascade,
  vendor_id uuid not null references public.vendors(id),
  cyclist_id uuid references public.cyclists(id) on delete set null,
  neighborhood_id uuid references public.neighborhoods(id) on delete set null,
  customer_name text not null,
  customer_phone text,
  delivery_notes text not null default '',
  payment_method public.payment_method not null default 'COD',
  status public.order_status not null default 'new',
  total_price numeric(12,2) not null default 0,
  item_count integer not null default 0,
  order_items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_fr text,
  name_ar text,
  icon_name text,
  image_url text,
  accent_color text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_ads (
  id uuid primary key default gen_random_uuid(),
  content text not null,
  content_fr text,
  content_ar text,
  image_url text,
  link_url text,
  bg_color text,
  text_color text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  content text not null,
  content_fr text,
  content_ar text,
  image_url text,
  link_url text,
  bg_color text,
  text_color text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.invoice_settings (
  id uuid primary key default gen_random_uuid(),
  store_name text,
  address text,
  phone text,
  tax_id text,
  footer_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.otp_requests (
  id uuid primary key default gen_random_uuid(),
  phone_number text not null,
  otp_code text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.vendor_carnet (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  customer_phone text not null,
  customer_name text,
  customer_cin text,
  current_debt numeric(12,2) not null default 0,
  max_limit numeric(12,2) not null default 0,
  status text not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (vendor_id, customer_phone)
);

create table if not exists public.carnet_payments (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  customer_phone text not null,
  amount_paid numeric(12,2) not null,
  created_at timestamptz not null default now()
);

create table if not exists public.global_settings (
  id uuid primary key default gen_random_uuid(),
  global_delivery_fee numeric not null default 10,
  minimum_order_amount numeric not null default 50,
  free_delivery_threshold numeric not null default 500,
  marketplace_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

CREATE TABLE IF NOT EXISTS public.vendor_service_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID NOT NULL REFERENCES public.vendors(id) ON DELETE CASCADE,
  neighborhood_id UUID NOT NULL REFERENCES public.neighborhoods(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (vendor_id, neighborhood_id)
);