import {
  CARD_PAYMENT_METHOD,
  paymentMethodsForCountry,
  isCardPaymentMethod,
} from '../data/country-payments';
import { countryLabel, type CatalogCountryCode } from '../types/catalog';
import PaymentBrandLogo, { VisaMastercardPair } from './PaymentBrandLogo';

interface PaymentMethodPickerProps {
  country: CatalogCountryCode;
  value: string;
  onChange: (id: string) => void;
}

export default function PaymentMethodPicker({ country, value, onChange }: PaymentMethodPickerProps) {
  const methods = paymentMethodsForCountry(country);
  const mobile = methods.filter((m) => !m.noPhone);
  const card = methods.find((m) => m.noPhone) || CARD_PAYMENT_METHOD;

  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-bold mb-1">Moyen de paiement</p>
        <p className="text-xs text-gray-500 mb-3">
          Mobile Money pour {countryLabel(country)}, ou carte Visa / Mastercard de
          n’importe quelle banque.
        </p>
      </div>

      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400 mb-2">
          Carte bancaire
        </p>
        <button
          type="button"
          onClick={() => onChange(card.id)}
          aria-pressed={isCardPaymentMethod(value)}
          className={`w-full flex items-center gap-3 text-left rounded-2xl border-2 px-3 py-3.5 transition-colors ${
            isCardPaymentMethod(value)
              ? 'border-[#1F2937] bg-white shadow-sm'
              : 'border-gray-100 bg-white hover:border-gray-300'
          }`}
        >
          <VisaMastercardPair className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold text-[#1F2937]">
              {card.label}
            </span>
            <span className="block text-[11px] text-gray-500">
              Toutes banques · 3-D Secure
            </span>
          </span>
        </button>
      </div>

      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gray-400 mb-2">
          Mobile Money
        </p>
        {mobile.length === 0 ? (
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
            Aucun opérateur Mobile Money pour ce pays.
          </p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2">
            {mobile.map((method) => {
              const selected = method.id === value;
              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => onChange(method.id)}
                  aria-pressed={selected}
                  className={`flex items-center gap-3 text-left rounded-2xl border-2 px-3 py-3 transition-colors ${
                    selected
                      ? 'border-[#1F2937] bg-white shadow-sm'
                      : 'border-gray-100 bg-white hover:border-gray-300'
                  }`}
                >
                  <span className="w-14 h-10 shrink-0 rounded-lg bg-white border border-gray-100 flex items-center justify-center overflow-hidden px-1">
                    <PaymentBrandLogo
                      brand={method.brand}
                      alt={method.label}
                      className="h-8 w-full object-contain"
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-extrabold text-[#1F2937] truncate">
                      {method.label}
                    </span>
                    <span className="block text-[11px] text-gray-500 truncate">
                      {method.hint} · {method.dial}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
