import {
  CARD_PAYMENT_METHOD,
  paymentMethodsForCountry,
  PAYMENT_BRAND_COLOR,
  isCardPaymentMethod,
} from '../data/country-payments';
import { countryLabel, type CatalogCountryCode } from '../types/catalog';
import { CreditCard } from 'lucide-react';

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
          Mobile Money pour {countryLabel(country)}, ou carte bancaire via Ecobank.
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
          <span
            className="w-12 h-12 shrink-0 rounded-xl flex items-center justify-center"
            style={{
              background: PAYMENT_BRAND_COLOR.card.bg,
              color: PAYMENT_BRAND_COLOR.card.fg,
            }}
          >
            <CreditCard size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold text-[#1F2937]">
              {card.label}
            </span>
            <span className="block text-[11px] text-gray-500">
              {card.hint} · 3-D Secure
            </span>
          </span>
          <span className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] font-extrabold tracking-wide px-1.5 py-0.5 rounded bg-[#1A1F71] text-white">
              VISA
            </span>
            <span className="text-[10px] font-extrabold tracking-wide px-1.5 py-0.5 rounded bg-[#EB001B] text-white">
              MC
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
              const color = PAYMENT_BRAND_COLOR[method.brand];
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
                  <span
                    className="w-10 h-10 shrink-0 rounded-xl flex items-center justify-center text-[10px] font-extrabold tracking-wide"
                    style={{ background: color.bg, color: color.fg }}
                  >
                    {method.brand === 'malitel' ? 'MT' : method.brand.slice(0, 2).toUpperCase()}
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
