/**
 * Acquéreur Ecobank International — encaissement Visa / Mastercard (toute banque émettrice)
 * via Mastercard Payment Gateway Services (MPGS) Hosted Checkout.
 * Le client paie avec sa carte habituelle ; les fonds arrivent sur le compte marchand Ecobank.
 *
 * Env :
 *   ECOBANK_MERCHANT_ID
 *   ECOBANK_API_PASSWORD
 *   ECOBANK_GATEWAY_HOST=ecobank.gateway.mastercard.com  (test: test-ecobank.mtf.gateway.mastercard.com)
 *   ECOBANK_API_VERSION=100
 *   ECOBANK_CURRENCY=XOF
 */

const APP_URL = (process.env.APP_URL || 'https://afrizones.com').replace(/\/$/, '');

export function ecobankConfigured() {
  return Boolean(process.env.ECOBANK_MERCHANT_ID && process.env.ECOBANK_API_PASSWORD);
}

export function ecobankGatewayHost() {
  return (
    process.env.ECOBANK_GATEWAY_HOST ||
    (process.env.ECOBANK_MODE === 'live'
      ? 'ecobank.gateway.mastercard.com'
      : 'test-ecobank.mtf.gateway.mastercard.com')
  );
}

function apiVersion() {
  return process.env.ECOBANK_API_VERSION || '100';
}

function merchantId() {
  return process.env.ECOBANK_MERCHANT_ID || '';
}

function authHeader() {
  const user = `merchant.${merchantId()}`;
  const pass = process.env.ECOBANK_API_PASSWORD || '';
  return `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
}

function sessionUrl() {
  return `https://${ecobankGatewayHost()}/api/rest/version/${apiVersion()}/merchant/${merchantId()}/session`;
}

export function hostedPayUrl(sessionId) {
  return `https://${ecobankGatewayHost()}/checkout/pay/${encodeURIComponent(sessionId)}`;
}

/**
 * @param {{
 *   orderId: string,
 *   amount: number,
 *   currency?: string,
 *   description?: string,
 *   returnUrl: string,
 *   customerEmail?: string | null,
 *   customerName?: string | null,
 * }} opts
 */
export async function initiateHostedCheckout(opts) {
  if (!ecobankConfigured()) {
    const err = new Error(
      'Ecobank non configuré. Renseignez ECOBANK_MERCHANT_ID et ECOBANK_API_PASSWORD sur le VPS.'
    );
    err.code = 'ECOBANK_NOT_CONFIGURED';
    throw err;
  }

  const amount = Number(opts.amount);
  if (!amount || amount <= 0) {
    throw new Error('Montant invalide.');
  }

  const currency = (opts.currency || process.env.ECOBANK_CURRENCY || 'XOF').toUpperCase();
  // XOF : certains acquirers attendent des décimales .00
  const amountStr = amount.toFixed(2);

  const body = {
    apiOperation: 'INITIATE_CHECKOUT',
    interaction: {
      operation: 'PURCHASE',
      returnUrl: opts.returnUrl,
      merchant: {
        name: 'AfriZone',
        url: APP_URL,
      },
      displayControl: {
        billingAddress: 'HIDE',
        customerEmail: opts.customerEmail ? 'OPTIONAL' : 'HIDE',
      },
    },
    order: {
      id: String(opts.orderId).slice(0, 40),
      amount: amountStr,
      currency,
      description: String(opts.description || 'Paiement AfriZone').slice(0, 127),
    },
  };

  if (opts.customerEmail || opts.customerName) {
    body.customer = {};
    if (opts.customerEmail) body.customer.email = opts.customerEmail;
    if (opts.customerName) {
      const parts = String(opts.customerName).trim().split(/\s+/);
      body.customer.firstName = parts[0] || 'Client';
      if (parts.length > 1) body.customer.lastName = parts.slice(1).join(' ');
    }
  }

  const res = await fetch(sessionUrl(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader(),
    },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.session?.id) {
    const msg =
      data?.error?.explanation ||
      data?.result ||
      data?.message ||
      `Ecobank HTTP ${res.status}`;
    const err = new Error(typeof msg === 'string' ? msg : 'Échec INITIATE_CHECKOUT Ecobank');
    err.provider = data;
    throw err;
  }

  return {
    sessionId: data.session.id,
    successIndicator: data.successIndicator,
    checkoutMode: data.checkoutMode,
    paymentUrl: hostedPayUrl(data.session.id),
    raw: data,
  };
}

/** Vérifie une commande côté gateway (optionnel, après retour). */
export async function retrieveOrder(orderId) {
  if (!ecobankConfigured()) return null;
  const url = `https://${ecobankGatewayHost()}/api/rest/version/${apiVersion()}/merchant/${merchantId()}/order/${encodeURIComponent(orderId)}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: authHeader() },
  });
  if (!res.ok) return null;
  return res.json().catch(() => null);
}
