import type { PaymentBrand } from '../data/country-payments';

const LOGO_SRC: Record<PaymentBrand | 'visa' | 'mastercard', string> = {
  orange: '/payments/orange-money.svg',
  moov: '/payments/moov.svg',
  telecel: '/payments/telecel.svg',
  // Malitel = marque Moov Africa au Mali
  malitel: '/payments/moov.svg',
  mtn: '/payments/mtn.svg',
  card: '/payments/visa.svg',
  visa: '/payments/visa.svg',
  mastercard: '/payments/mastercard.svg',
};

interface PaymentBrandLogoProps {
  brand: PaymentBrand | 'visa' | 'mastercard';
  alt?: string;
  className?: string;
}

/** Logo paiement officiel (SVG local). */
export default function PaymentBrandLogo({
  brand,
  alt,
  className = 'h-7 w-auto',
}: PaymentBrandLogoProps) {
  return (
    <img
      src={LOGO_SRC[brand]}
      alt={alt || brand}
      className={className}
      loading="lazy"
      decoding="async"
      draggable={false}
    />
  );
}

export function VisaMastercardPair({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <PaymentBrandLogo brand="visa" alt="Visa" className="h-8 w-[50px] object-contain" />
      <PaymentBrandLogo
        brand="mastercard"
        alt="Mastercard"
        className="h-8 w-[50px] object-contain"
      />
    </span>
  );
}
