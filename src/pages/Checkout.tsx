import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { CheckCircle, MapPin, Navigation } from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { formatPrice } from '../services/catalog';
import { selectedOptionsText } from '../lib/catalog-config';
import { placeOrders, type PaymentMethod } from '../services/orders';
import { fetchDefaultAddress, fetchMyAddresses, type AddressView } from '../services/account';
import PaymentMethodPicker from '../components/PaymentMethodPicker';
import ServiceCountryGuard from '../components/ServiceCountryGuard';
import {
  isCardPaymentMethod,
  paymentMethodById,
  paymentMethodLabel,
  paymentMethodsForCountry,
} from '../data/country-payments';
import {
  CARD_PAYMENT_HINT,
  isLivePayment,
  isPaymentTestMode,
  startCheckout,
  TEST_PAYMENT_HINT,
} from '../services/payments';
import { previewClubShippingDiscount } from '../services/subscriptions';
import {
  CATALOG_COUNTRIES,
  CITIES_BY_COUNTRY,
  capitalForCountry,
  countryCodeFromLabelOrCity,
  type CatalogCountryCode,
} from '../types/catalog';
import { useCountry } from '../context/CountryContext';
import { isServiceCountry } from '../lib/geo-country';

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { summary, refreshCart } = useCart();
  const { country: siteCountry } = useCountry();
  const [addresses, setAddresses] = useState<AddressView[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [address, setAddress] = useState('');
  const [shipCountry, setShipCountry] = useState<CatalogCountryCode>(siteCountry || 'SN');
  const [city, setCity] = useState(() => capitalForCountry(siteCountry || 'SN'));
  const [phone, setPhone] = useState(user?.phone || '');
  const [payPhone, setPayPhone] = useState(user?.phone || '');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [notes, setNotes] = useState('');
  const [shippingLat, setShippingLat] = useState<number | null>(null);
  const [shippingLng, setShippingLng] = useState<number | null>(null);
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoHint, setGeoHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [doneIds, setDoneIds] = useState<string[] | null>(null);
  const [clubDiscount, setClubDiscount] = useState(0);
  const [lastTx, setLastTx] = useState<string | null>(null);

  useEffect(() => {
    const methods = paymentMethodsForCountry(siteCountry);
    setPaymentMethod((current) =>
      methods.some((m) => m.id === current) ? current : methods[0]?.id || ''
    );
  }, [siteCountry]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const list = await fetchMyAddresses(user.id);
        setAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0] || (await fetchDefaultAddress(user.id));
        if (def) {
          setSelectedAddressId(def.id);
          setAddress(def.address);
          const code =
            countryCodeFromLabelOrCity(def.country) ||
            countryCodeFromLabelOrCity(def.city) ||
            siteCountry;
          setShipCountry(code);
          setCity(def.city || capitalForCountry(code));
          setPhone(def.phone);
          setPayPhone(def.phone);
          if (def.lat != null && def.lng != null) {
            setShippingLat(def.lat);
            setShippingLng(def.lng);
            setManualLat(String(def.lat));
            setManualLng(String(def.lng));
            setGeoHint('Position reprise depuis votre adresse enregistrée.');
          }
        }
        const disc = await previewClubShippingDiscount();
        setClubDiscount(disc);
      } catch {
        /* ignore */
      }
    })();
  }, [user]);

  const applyAddress = (id: string) => {
    setSelectedAddressId(id);
    const a = addresses.find((x) => x.id === id);
    if (!a) return;
    setAddress(a.address);
    const code =
      countryCodeFromLabelOrCity(a.country) ||
      countryCodeFromLabelOrCity(a.city) ||
      shipCountry;
    setShipCountry(code);
    setCity(a.city || capitalForCountry(code));
    setPhone(a.phone);
    setPayPhone(a.phone);
    if (a.lat != null && a.lng != null) {
      setShippingLat(a.lat);
      setShippingLng(a.lng);
      setManualLat(String(a.lat));
      setManualLng(String(a.lng));
      setGeoHint('Position reprise depuis votre adresse enregistrée.');
    } else {
      setShippingLat(null);
      setShippingLng(null);
      setManualLat('');
      setManualLng('');
      setGeoHint(null);
    }
  };

  const syncManualFields = (lat: number | null, lng: number | null) => {
    setManualLat(lat != null ? String(lat) : '');
    setManualLng(lng != null ? String(lng) : '');
  };

  const applyManualCoords = (latStr: string, lngStr: string) => {
    setManualLat(latStr);
    setManualLng(lngStr);
    const lat = Number(latStr.replace(',', '.'));
    const lng = Number(lngStr.replace(',', '.'));
    if (!latStr.trim() && !lngStr.trim()) {
      setShippingLat(null);
      setShippingLng(null);
      setGeoHint(null);
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setGeoHint('Saisissez des nombres valides pour latitude et longitude.');
      return;
    }
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      setGeoHint('Latitude (−90…90) et longitude (−180…180) hors plage.');
      return;
    }
    setShippingLat(lat);
    setShippingLng(lng);
    setGeoHint('Position saisie manuellement (livraison à un autre lieu).');
  };

  const captureLocation = () => {
    setGeoHint(null);
    if (!navigator.geolocation) {
      setGeoHint('La géolocalisation n’est pas disponible sur cet appareil.');
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setShippingLat(pos.coords.latitude);
        setShippingLng(pos.coords.longitude);
        syncManualFields(pos.coords.latitude, pos.coords.longitude);
        setGeoHint(
          `Position capturée (±${Math.round(pos.coords.accuracy || 0)} m). Le livreur pourra s’y rendre.`
        );
        setGeoLoading(false);
      },
      (err) => {
        setGeoHint(
          err.code === err.PERMISSION_DENIED
            ? 'Permission refusée. Autorisez la localisation dans le navigateur.'
            : 'Impossible d’obtenir la position. Réessayez à l’extérieur.'
        );
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 }
    );
  };

  const clearLocation = () => {
    setShippingLat(null);
    setShippingLng(null);
    syncManualFields(null, null);
    setGeoHint(null);
  };

  if (!authLoading && !isAuthenticated) {
    return <Navigate to="/auth/login" replace state={{ from: '/checkout' }} />;
  }

  if (!summary?.items.length && !doneIds) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="max-w-xl mx-auto px-4 py-16 text-center">
          <p className="text-gray-600 mb-4">Panier vide.</p>
          <Link to="/catalogue" className="text-[#FF6B00] font-bold">
            Voir le catalogue
          </Link>
        </main>
        <Footer />
      </div>
    );
  }

  if (doneIds) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <main className="max-w-lg mx-auto px-4 py-16 text-center">
          <div className="bg-white border rounded-2xl p-8">
            <CheckCircle size={48} className="mx-auto text-[#00A651] mb-4" />
            <h1 className="text-2xl font-extrabold mb-2">Paiement confirmé</h1>
            <p className="text-gray-500 text-sm mb-6">
              {doneIds.length > 1
                ? `${doneIds.length} commandes créées (un ticket par vendeur).`
                : 'Votre commande est payée et confirmée.'}{' '}
              Moyen : {paymentMethodLabel(paymentMethod)}
              {lastTx ? ` · réf. ${lastTx}` : ''}.
              {isPaymentTestMode(paymentMethod) ? ' Mode test — aucun débit réel.' : ''}
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => navigate('/commandes')}
                className="py-3 bg-[#FF6B00] text-white rounded-xl font-bold"
              >
                Voir mes commandes
              </button>
              <Link to="/" className="py-3 text-sm font-semibold text-gray-600">
                Retour à l&apos;accueil
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      if (!paymentMethod) throw new Error('Choisissez un moyen de paiement.');
      if (!isServiceCountry(shipCountry) || !isServiceCountry(siteCountry)) {
        throw new Error(
          'Paiement réservé au Sénégal, Burkina Faso, Mali et Guinée.'
        );
      }
      const card = isCardPaymentMethod(paymentMethod);
      const paidWith = card ? '' : payPhone.trim() || phone.trim();
      if (!card && paidWith.replace(/\D/g, '').length < 8) {
        throw new Error('Indiquez le numéro Mobile Money utilisé pour payer.');
      }
      const shipCut = Math.min(clubDiscount, summary?.shippingEstimate ?? 0);
      const payAmount = Math.max(0, (summary?.total ?? 0) - shipCut);
      const orderPayload = {
        shippingAddress: address,
        shippingCity: city,
        shippingCountry: shipCountry,
        shippingPhone: phone,
        shippingLat,
        shippingLng,
        notes,
        paymentMethod: paymentMethod as PaymentMethod,
        paymentPhone: paidWith || phone.trim() || 'carte',
      };

      // Carte live Ecobank : commande unpaid → Hosted Checkout → retour /paiement/retour
      if (card && isLivePayment(paymentMethod)) {
        const ids = await placeOrders(user.id, {
          ...orderPayload,
          markPaid: false,
        });
        const checkout = await startCheckout({
          amount: payAmount,
          phone: paidWith,
          provider: paymentMethod,
          kind: 'order',
          orderIds: ids,
          customerName: user.fullName,
          customerEmail: user.email,
          country: siteCountry,
        });
        if (checkout.paymentUrl) {
          window.location.assign(checkout.paymentUrl);
          return;
        }
        throw new Error('URL de paiement par carte indisponible.');
      }

      const checkout = await startCheckout({
        amount: payAmount,
        phone: paidWith,
        provider: paymentMethod,
        kind: 'order',
        customerName: user.fullName,
        customerEmail: user.email,
        country: siteCountry,
      });
      if (checkout.paymentUrl) {
        window.location.assign(checkout.paymentUrl);
        return;
      }
      const ids = await placeOrders(user.id, {
        ...orderPayload,
        paymentTransactionId: checkout.transactionId,
        markPaid: true,
      });

      setLastTx(checkout.transactionId);
      await refreshCart();
      setDoneIds(ids);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur commande');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ServiceCountryGuard action="paiement">
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="max-w-7xl mx-auto px-4 py-8">
        <h1 className="text-2xl md:text-3xl font-extrabold mb-6">Checkout</h1>
        <form onSubmit={onSubmit} className="grid lg:grid-cols-[1fr_320px] gap-6">
          <div className="bg-white border border-gray-100 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-extrabold">Adresse de livraison</h2>
              <Link to="/compte/adresses" className="text-xs font-semibold text-[#FF6B00]">
                Gérer mes adresses
              </Link>
            </div>
            {addresses.length > 0 && (
              <div>
                <label className="block text-sm font-bold mb-2">Choisir une adresse enregistrée</label>
                <select
                  value={selectedAddressId}
                  onChange={(e) => applyAddress(e.target.value)}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white"
                >
                  {addresses.map((a) => (
                    <option key={a.id} value={a.id}>
                      {(a.label || 'Adresse') +
                        (a.isDefault ? ' ★' : '') +
                        ` — ${a.address}, ${a.city}`}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="block text-sm font-bold mb-2">Adresse *</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
                placeholder="Quartier, rue, repère..."
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-[#FF6B00] focus:outline-none"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-bold mb-2">Pays *</label>
                <select
                  value={shipCountry}
                  onChange={(e) => {
                    const code = e.target.value as CatalogCountryCode;
                    setShipCountry(code);
                    setCity(capitalForCountry(code));
                  }}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white"
                >
                  {CATALOG_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold mb-2">Ville *</label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl bg-white"
                >
                  {CITIES_BY_COUNTRY[shipCountry].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold mb-2">Téléphone livraison *</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                placeholder="+221 ..."
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-[#FF6B00] focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border-2 border-dashed border-[#00A651]/40 bg-[#00A651]/5 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-xl bg-[#00A651] text-white p-2">
                  <Navigation size={18} />
                </div>
                <div className="flex-1">
                  <p className="font-extrabold text-sm">Localisation GPS pour le livreur</p>
                  <p className="text-xs text-gray-600 mt-1 leading-relaxed">
                    En plus de l’adresse textuelle, partagez votre position pour que le livreur
                    puisse vous retrouver précisément (Maps / suivi).
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={captureLocation}
                  disabled={geoLoading}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#00A651] text-white rounded-xl text-sm font-bold disabled:opacity-60"
                >
                  <MapPin size={16} />
                  {geoLoading ? 'Localisation…' : 'Utiliser ma position'}
                </button>
                {shippingLat != null && shippingLng != null && (
                  <button
                    type="button"
                    onClick={clearLocation}
                    className="px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-600"
                  >
                    Effacer
                  </button>
                )}
              </div>
              <div className="pt-1">
                <p className="text-xs font-bold text-gray-700 mb-2">
                  Ou saisie manuelle (autre lieu de livraison)
                </p>
                <p className="text-[11px] text-gray-500 mb-2 leading-relaxed">
                  Collez les coordonnées depuis Google Maps si la livraison doit se faire ailleurs
                  que votre position actuelle.
                </p>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Latitude</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={manualLat}
                      onChange={(e) => applyManualCoords(e.target.value, manualLng)}
                      placeholder="ex. 12.37140"
                      className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:border-[#00A651] focus:outline-none bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Longitude</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={manualLng}
                      onChange={(e) => applyManualCoords(manualLat, e.target.value)}
                      placeholder="ex. -1.51966"
                      className="w-full px-3 py-2.5 border-2 border-gray-200 rounded-xl text-sm focus:border-[#00A651] focus:outline-none bg-white"
                    />
                  </div>
                </div>
              </div>
              {shippingLat != null && shippingLng != null ? (
                <p className="text-xs font-semibold text-[#00A651]">
                  ✓ GPS enregistré : {shippingLat.toFixed(5)}, {shippingLng.toFixed(5)}
                </p>
              ) : (
                <p className="text-xs text-amber-700 font-medium">
                  Recommandé : sans GPS, le livreur utilisera seulement la ville / l’adresse.
                </p>
              )}
              {geoHint && <p className="text-xs text-gray-600">{geoHint}</p>}
            </div>

            <div>
              <label className="block text-sm font-bold mb-2">Instructions (optionnel)</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl resize-none focus:border-[#FF6B00] focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-[#FF6B00]/30 bg-orange-50/60 p-4 space-y-3">
              <h2 className="font-extrabold">Paiement</h2>
              <PaymentMethodPicker
                country={siteCountry}
                value={paymentMethod}
                onChange={setPaymentMethod}
              />
              {isCardPaymentMethod(paymentMethod) ? (
                <p className="text-sm text-gray-600 leading-relaxed">{CARD_PAYMENT_HINT}</p>
              ) : (
                <div>
                  <label className="block text-sm font-bold mb-2">
                    Numéro {paymentMethodLabel(paymentMethod)}
                  </label>
                  <input
                    value={payPhone}
                    onChange={(e) => setPayPhone(e.target.value)}
                    placeholder={`${paymentMethodById(paymentMethod)?.dial || ''} …`}
                    className="w-full px-4 py-3 border-2 border-gray-200 rounded-xl focus:border-[#FF6B00] focus:outline-none bg-white"
                  />
                </div>
              )}
              {isPaymentTestMode(paymentMethod) ? (
                <p className="text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed">
                  {TEST_PAYMENT_HINT}
                </p>
              ) : !isCardPaymentMethod(paymentMethod) ? (
                <p className="text-sm text-gray-600 leading-relaxed">
                  Vous allez recevoir une demande de confirmation sur votre téléphone.
                </p>
              ) : null}
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-3 text-sm">
                {error}
              </div>
            )}
          </div>

          <aside className="bg-white border border-gray-100 rounded-2xl p-5 h-fit">
            <h2 className="font-extrabold mb-4">Récapitulatif</h2>
            <ul className="space-y-2 text-sm mb-4 max-h-48 overflow-y-auto">
              {summary?.items.map((i) => (
                <li key={i.id} className="flex justify-between gap-2">
                  <span className="text-gray-600 truncate">
                    {i.quantity}× {i.product.name}
                    {selectedOptionsText(i.selectedOptions) && (
                      <span className="block text-[11px] text-gray-400">
                        {selectedOptionsText(i.selectedOptions)}
                      </span>
                    )}
                  </span>
                  <span className="font-semibold shrink-0">
                    {formatPrice(i.product.price * i.quantity)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="space-y-2 text-sm border-t pt-3 mb-4">
              <div className="flex justify-between">
                <span className="text-gray-500">Sous-total</span>
                <span>{formatPrice(summary?.subtotal ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Livraison</span>
                <span className="font-semibold">{formatPrice(summary?.shippingEstimate ?? 0)}</span>
              </div>
              {clubDiscount > 0 && (
                <div className="flex justify-between text-[#00A651] font-semibold">
                  <span>Remise AfriZone Club</span>
                  <span>
                    −
                    {formatPrice(
                      Math.min(clubDiscount, summary?.shippingEstimate ?? clubDiscount)
                    )}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-base font-extrabold">
                <span>Total à payer</span>
                <span className="text-[#FF6B00]">
                  {formatPrice(
                    Math.max(
                      0,
                      (summary?.total ?? 0) -
                        Math.min(clubDiscount, summary?.shippingEstimate ?? 0)
                    )
                  )}
                </span>
              </div>
            </div>
            <p
              className={`text-[11px] font-semibold mb-3 ${
                shippingLat != null && shippingLng != null
                  ? 'text-[#00A651]'
                  : 'text-amber-600'
              }`}
            >
              {shippingLat != null && shippingLng != null
                ? '✓ Localisation GPS jointe pour le livreur'
                : '⚠ Pas de GPS — adresse texte seule'}
            </p>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 bg-[#00A651] hover:bg-[#008A43] disabled:bg-gray-300 text-white rounded-xl font-bold"
            >
              {loading
                ? isPaymentTestMode(paymentMethod)
                  ? 'Simulation du paiement...'
                  : isCardPaymentMethod(paymentMethod)
                    ? 'Redirection paiement sécurisé…'
                    : 'Paiement en cours...'
                : isPaymentTestMode(paymentMethod)
                  ? `Tester le paiement · ${formatPrice(
                      Math.max(
                        0,
                        (summary?.total ?? 0) -
                          Math.min(clubDiscount, summary?.shippingEstimate ?? 0)
                      )
                    )}`
                  : `Payer ${formatPrice(
                      Math.max(
                        0,
                        (summary?.total ?? 0) -
                          Math.min(clubDiscount, summary?.shippingEstimate ?? 0)
                      )
                    )}`}
            </button>
          </aside>
        </form>
      </main>
      <Footer />
    </div>
    </ServiceCountryGuard>
  );
}
