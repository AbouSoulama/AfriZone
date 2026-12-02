-- AfriZone 037 — Paiement carte Visa/Mastercard (Ecobank / MPGS)
-- Colonnes session Hosted Checkout + finalisation serveur

alter table public.payment_intents
  add column if not exists success_indicator text,
  add column if not exists session_id text,
  add column if not exists provider_meta jsonb not null default '{}'::jsonb;

create or replace function public.complete_card_payment(
  p_transaction_id text,
  p_result_indicator text default null,
  p_operator text default 'ecobank'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_intent public.payment_intents%rowtype;
  v_orders int := 0;
  v_parcels int := 0;
begin
  select * into v_intent
  from public.payment_intents
  where transaction_id = p_transaction_id
  for update;

  if not found then
    raise exception 'Session de paiement introuvable';
  end if;

  if v_intent.status = 'paid' then
    return jsonb_build_object(
      'ok', true,
      'already', true,
      'kind', v_intent.kind,
      'order_ids', to_jsonb(v_intent.order_ids),
      'parcel_id', v_intent.parcel_id
    );
  end if;

  -- Si un success_indicator est stocké, le resultIndicator doit correspondre
  if coalesce(v_intent.success_indicator, '') <> ''
     and coalesce(p_result_indicator, '') <> ''
     and v_intent.success_indicator is distinct from p_result_indicator then
    update public.payment_intents
    set status = 'failed', updated_at = now()
    where id = v_intent.id;
    raise exception 'Paiement carte non confirmé (indicateur invalide)';
  end if;

  update public.payment_intents
  set
    status = 'paid',
    operator_name = coalesce(p_operator, operator_name, 'ecobank'),
    updated_at = now()
  where id = v_intent.id;

  if v_intent.kind = 'order' and coalesce(array_length(v_intent.order_ids, 1), 0) > 0 then
    update public.orders
    set
      status = 'confirmed',
      payment_status = 'paid',
      updated_at = now()
    where id = any (v_intent.order_ids)
      and payment_status is distinct from 'paid';
    get diagnostics v_orders = row_count;
  end if;

  if v_intent.kind = 'parcel' and v_intent.parcel_id is not null then
    update public.parcel_shipments
    set
      payment_status = 'paid',
      updated_at = now()
    where id = v_intent.parcel_id
      and payment_status is distinct from 'paid';
    get diagnostics v_parcels = row_count;
  end if;

  if v_intent.kind = 'subscription' and v_intent.subscription_id is not null then
    perform public.activate_subscription(v_intent.subscription_id);
  end if;

  return jsonb_build_object(
    'ok', true,
    'already', false,
    'kind', v_intent.kind,
    'order_ids', to_jsonb(v_intent.order_ids),
    'parcel_id', v_intent.parcel_id,
    'orders_updated', v_orders,
    'parcels_updated', v_parcels
  );
end;
$$;

revoke all on function public.complete_card_payment(text, text, text) from public;
grant execute on function public.complete_card_payment(text, text, text) to service_role;
