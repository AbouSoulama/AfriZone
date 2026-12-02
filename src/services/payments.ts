/**
 * Paiements AfriZone — Mobile Money + carte Visa/Mastercard (toute banque).
 * Acquéreur carte : Ecobank International (MPGS Hosted Checkout).
 *
 * Mode test (défaut) : simulation sans débit.
 * Carte live : VITE_PAYMENT_MODE=live + VITE_CARD_LIVE=1 + clés ECOBANK_* sur le VPS.
 * Mobile Money live : + VITE_OPERATORS_LIVE=1 après contrats opérateurs.
 */
import { isCardPaymentMethod, paymentMethodLabel } from '../data/country-payments';
import {
  assertCanRegisterOrPay,
  isServiceCountry,
  serviceUnavailableMessage,
} from '../lib/geo-country';
import { supabase } from '../lib/supabase';

export type PaymentChannel = 'mobile_money' | 'wave' | 'card';
export type MobileMoneyOperator = 'orange_money' | 'moov_money' | 'mtn_money';
/** Anciens identifiants. Les nouveaux moyens sont `orange_bf`, `moov_bf`, etc. */
export type MobileMoneyProvider = MobileMoneyOperator | 'wave' | 'mobile_money' | (string & {});

export interface PaymentProviderOption {
  id: MobileMoneyProvider;
  label: string;
  hint: string;
}

export interface MobileMoneyOperatorOption {
  id: MobileMoneyOperator;
  label: string;
  hint: string;
}

export interface PaymentChannelOption {
  id: PaymentChannel;
  label: string;
  hint: string;
}

export const PAYMENT_CHANNELS: PaymentChannelOption[] = [
  {
    id: 'mobile_money',
    label: 'Mobile Money',
    hint: 'Orange · Moov · MTN',
  },
  {
    id: 'wave',
    label: 'Wave',
    hint: 'SN · CI',
  },
];

/** Opérateurs sous la catégorie Mobile Money */
export const MOBILE_MONEY_OPERATORS: MobileMoneyOperatorOption[] = [
  { id: 'orange_money', label: 'Orange Money', hint: 'SN · BF · ML' },
  { id: 'moov_money', label: 'Moov Money', hint: 'BF · ML' },
  { id: 'mtn_money', label: 'MTN Money', hint: 'CI · GH' },
];

/** @deprecated utiliser PAYMENT_CHANNELS + MOBILE_MONEY_OPERATORS */
export const MOBILE_MONEY_PROVIDERS: PaymentProviderOption[] = [
  ...MOBILE_MONEY_OPERATORS,
  { id: 'wave', label: 'Wave', hint: 'SN · CI' },
];

export interface ChargeMobileMoneyInput {
  amount: number;
  currency?: string;
  phone: string;
  provider: MobileMoneyProvider;
  orderRef?: string;
}

export interface ChargeMobileMoneyResult {
  success: boolean;
  transactionId: string;
  provider: MobileMoneyProvider;
  mode: 'simulate' | 'live';
  message: string;
}

export interface StartCheckoutInput {
  amount: number;
  phone: string;
  provider: string;
  kind: 'order' | 'parcel' | 'subscription';
  orderIds?: string[];
  parcelId?: string;
  subscriptionId?: string;
  customerName?: string;
  customerEmail?: string | null;
  country?: string;
}

export interface StartCheckoutResult {
  mode: 'simulate' | 'live';
  transactionId: string;
  paymentUrl?: string;
  amount?: number;
}

/**
 * Les APIs opérateurs ne sont pas encore branchées.
 * Tant que VITE_OPERATORS_LIVE n’est pas à « 1 », on reste en mode test
 * même si VITE_PAYMENT_MODE=live (évite de bloquer les essais).
 */
export function areOperatorPaymentsReady(): boolean {
  const flag = (import.meta.env.VITE_OPERATORS_LIVE as string | undefined)?.toLowerCase();
  return flag === '1' || flag === 'true' || flag === 'yes';
}

export function areCardPaymentsReady(): boolean {
  const flag = (import.meta.env.VITE_CARD_LIVE as string | undefined)?.toLowerCase();
  return flag === '1' || flag === 'true' || flag === 'yes';
}

function paymentMode(provider?: string): 'simulate' | 'live' {
  const mode = (import.meta.env.VITE_PAYMENT_MODE as string | undefined)?.toLowerCase();
  if (mode !== 'live') return 'simulate';
  if (isCardPaymentMethod(provider)) {
    return areCardPaymentsReady() ? 'live' : 'simulate';
  }
  return areOperatorPaymentsReady() ? 'live' : 'simulate';
}

/** true uniquement quand le débit réel est effectivement actif (MM ou carte). */
export function isLivePayment(provider?: string): boolean {
  return paymentMode(provider) === 'live';
}

/** true tant que les contrats marchands ne sont pas branchés. */
export function isPaymentTestMode(provider?: string): boolean {
  return !isLivePayment(provider);
}

/** @deprecated FedaPay retiré — toujours false. */
export function isFedaPaySandbox(): boolean {
  return false;
}

export async function startCheckout(input: StartCheckoutInput): Promise<StartCheckoutResult> {
  if (!input.amount || input.amount <= 0) {
    throw new Error('Montant de paiement invalide.');
  }
  if (!input.provider) {
    throw new Error('Choisissez un moyen de paiement.');
  }

  const card = isCardPaymentMethod(input.provider);
  if (!card) {
    const phone = input.phone.trim();
    if (!phone || phone.replace(/\D/g, '').length < 8) {
      throw new Error('Numéro de paiement invalide (au moins 8 chiffres).');
    }
  }

  // Restriction pays : GPS / IP doivent confirmer SN, BF, ML ou GN.
  await assertCanRegisterOrPay();
  if (input.country && !isServiceCountry(input.country)) {
    throw new Error(serviceUnavailableMessage(input.country));
  }

  if (card) {
    return startCardCheckout(input);
  }

  if (paymentMode(input.provider) !== 'live') {
    const tx = makeTxId(input.provider);
    await new Promise((r) => setTimeout(r, 700));
    return { mode: 'simulate', transactionId: tx, amount: input.amount };
  }

  throw new Error(OPERATOR_COLLECTION_NOT_READY);
}

/** Initie un paiement carte Ecobank (Hosted Checkout) ou simule en mode test. */
export async function startCardCheckout(
  input: StartCheckoutInput
): Promise<StartCheckoutResult> {
  if (paymentMode('card_ecobank') !== 'live') {
    const tx = `CARD-SIM-${Date.now().toString(36).toUpperCase()}`;
    await new Promise((r) => setTimeout(r, 600));
    return { mode: 'simulate', transactionId: tx, amount: input.amount };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const userId = sessionData.session?.user?.id;
  const token = sessionData.session?.access_token;
  if (!userId || !token) throw new Error('Connectez-vous pour payer.');

  const transactionId = `ECO-${Date.now().toString(36).toUpperCase()}${Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase()}`.slice(0, 40);

  const { error: intentErr } = await supabase.from('payment_intents').insert({
    transaction_id: transactionId,
    user_id: userId,
    kind: input.kind === 'subscription' ? 'subscription' : input.kind === 'parcel' ? 'parcel' : 'order',
    amount: Math.round(input.amount),
    currency: 'XOF',
    provider: 'ecobank',
    status: 'pending',
    order_ids: input.orderIds || [],
    parcel_id: input.parcelId || null,
    subscription_id: input.subscriptionId || null,
  });
  if (intentErr) throw new Error(intentErr.message);

  const { apiBase } = await import('../lib/api-base');
  const res = await fetch(`${apiBase()}/payments/card/init`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      amount: input.amount,
      transactionId,
      orderIds: input.orderIds || [],
      kind: input.kind,
      description: `AfriZone · ${input.kind}`,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
    }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    checkoutUrl?: string;
    error?: string;
    unavailable?: boolean;
  };
  if (!res.ok || !body.ok || !body.checkoutUrl) {
    throw new Error(
      body.error ||
        (body.unavailable
          ? 'Paiement par carte non configuré sur le serveur (compte marchand Ecobank).'
          : 'Impossible d’ouvrir le paiement par carte.')
    );
  }

  return {
    mode: 'live',
    transactionId,
    paymentUrl: body.checkoutUrl,
    amount: input.amount,
  };
}

export async function confirmCardCheckout(
  transactionId: string,
  resultIndicator?: string | null
): Promise<{
  status: string;
  providerStatus?: string;
  kind?: string;
  orderIds?: string[];
  parcelId?: string | null;
}> {
  if (transactionId.startsWith('CARD-SIM-') && isPaymentTestMode('card_ecobank')) {
    return { status: 'paid', providerStatus: 'approved' };
  }

  const { apiBase } = await import('../lib/api-base');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Connectez-vous pour vérifier le paiement.');

  const res = await fetch(`${apiBase()}/payments/card/confirm`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ transactionId, resultIndicator: resultIndicator || null }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok && !body.status) {
    throw new Error(body.error || 'Vérification carte impossible.');
  }
  return body;
}

export async function checkCheckout(
  transactionId: string,
  opts?: { resultIndicator?: string | null }
): Promise<{
  status: string;
  providerStatus?: string;
  /** @deprecated alias providerStatus */
  cinetpayStatus?: string;
  kind?: string;
  orderIds?: string[];
  parcelId?: string | null;
}> {
  if (
    isPaymentTestMode() &&
    (transactionId.startsWith('MM-') || transactionId.startsWith('CARD-SIM-'))
  ) {
    return { status: 'paid', providerStatus: 'approved' };
  }

  if (transactionId.startsWith('ECO-') || transactionId.startsWith('CARD-')) {
    return confirmCardCheckout(transactionId, opts?.resultIndicator);
  }

  const { apiBase } = await import('../lib/api-base');
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Connectez-vous pour payer.');

  const res = await fetch(`${apiBase()}/payments/mobile-money`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'check', transactionId }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Vérification du paiement impossible.');
  return {
    ...body,
    cinetpayStatus: body.providerStatus,
  };
}

function makeTxId(provider: string): string {
  const slug = provider.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase() || 'MM';
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  return `MM-${slug}-${Date.now()}-${rand}`;
}

/** Simulation locale (équivalent de startCheckout en mode test). */
export async function chargeMobileMoney(
  input: ChargeMobileMoneyInput
): Promise<ChargeMobileMoneyResult> {
  const result = await startCheckout({
    amount: input.amount,
    phone: input.phone,
    provider: input.provider,
    kind: 'order',
  });
  return {
    success: true,
    transactionId: result.transactionId,
    provider: input.provider,
    mode: result.mode,
    message:
      result.mode === 'simulate'
        ? `Paiement test confirmé (${result.transactionId}). Aucun débit réel.`
        : `Paiement initié (${result.transactionId}).`,
  };
}

export function providerLabel(id: string): string {
  return paymentMethodLabel(id);
}

export const OPERATOR_COLLECTION_NOT_READY =
  'Le prélèvement réel n’est pas encore branché. Passez en mode test (VITE_PAYMENT_MODE=simulate) ou activez VITE_OPERATORS_LIVE=1 après les contrats marchands.';

export const TEST_PAYMENT_HINT =
  'Mode test actif : aucun argent n’est débité. Mobile Money ou carte Visa/Mastercard sont simulés.';

export const CARD_PAYMENT_HINT =
  'Payez avec une Visa ou Mastercard de n’importe quelle banque. Paiement sécurisé 3-D Secure ; AfriZone encaisse via Ecobank International.';

export function channelFromProvider(provider: MobileMoneyProvider): PaymentChannel {
  return provider === 'wave' ? 'wave' : 'mobile_money';
}
