import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  MapPin,
  Package,
  Star,
  Store,
  Tag,
} from 'lucide-react';
import Header from '../components/Header';
import Footer from '../components/Footer';
import ProductCard from '../components/catalog/ProductCard';
import ReviewsSection from '../components/reviews/ReviewsSection';
import VendorBadges from '../components/vendors/VendorBadges';
import {
  fetchVendorBySlug,
  fetchVendorProducts,
} from '../services/catalog';
import { countryLabel, type CatalogProduct, type CatalogVendor } from '../types/catalog';

export default function VendorShopPage() {
  const { slug } = useParams<{ slug: string }>();
  const [vendor, setVendor] = useState<CatalogVendor | null>(null);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const v = await fetchVendorBySlug(slug);
        if (cancelled) return;
        if (!v) {
          setError('Boutique introuvable ou non validée');
          setVendor(null);
          setProducts([]);
          return;
        }
        setVendor(v);
        const list = await fetchVendorProducts(v.id);
        if (!cancelled) setProducts(list);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Erreur de chargement');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [slug]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))),
    [products]
  );

  const filtered = categoryFilter
    ? products.filter((p) => p.category === categoryFilter)
    : products;

  const placeLabel = vendor
    ? [vendor.city, countryLabel(vendor.country) || vendor.country].filter(Boolean).join(', ')
    : '';

  return (
    <div className="min-h-screen bg-[#F7F5F2]">
      <Header />

      {loading && (
        <div className="animate-pulse">
          <div className="h-52 md:h-72 bg-gradient-to-r from-orange-200 to-emerald-200" />
          <div className="max-w-7xl mx-auto px-4 -mt-12 pb-16 space-y-4">
            <div className="w-28 h-28 rounded-[1.75rem] bg-white shadow" />
            <div className="h-8 w-64 bg-white/80 rounded-xl" />
            <div className="h-4 w-96 max-w-full bg-white/60 rounded-lg" />
          </div>
        </div>
      )}

      {error && !loading && (
        <main className="max-w-3xl mx-auto px-4 py-16">
          <div className="rounded-3xl border border-red-200 bg-red-50 px-6 py-10 text-center text-red-700">
            {error}
          </div>
          <div className="mt-6 text-center">
            <Link
              to="/catalogue"
              className="inline-flex items-center gap-2 text-sm font-bold text-[#FF6B00]"
            >
              <ArrowLeft size={16} /> Retour au catalogue
            </Link>
          </div>
        </main>
      )}

      {!loading && vendor && (
        <>
          {/* ── Cover / identité ───────────────────────────────────── */}
          <section className="relative overflow-hidden">
            <div className="relative h-44 sm:h-56 md:h-72">
              <div className="absolute inset-0 bg-[linear-gradient(115deg,#FF6B00_0%,#F25500_42%,#00A651_100%)]" />
              <div className="absolute inset-0 bg-grid-light opacity-40 mix-blend-overlay" />
              {vendor.shopLogoUrl && (
                <img
                  src={vendor.shopLogoUrl}
                  alt=""
                  aria-hidden
                  className="absolute inset-0 w-full h-full object-cover opacity-[0.22] scale-110 blur-[2px]"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/10 to-transparent" />
              <div className="absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-[#FF8A2B]/30 blur-[90px]" />
              <div className="absolute -top-20 right-0 w-80 h-80 rounded-full bg-[#10C86E]/25 blur-[100px]" />

              <div className="relative max-w-7xl mx-auto px-4 h-full flex items-start pt-5">
                <Link
                  to="/catalogue"
                  className="inline-flex items-center gap-2 rounded-full bg-black/25 backdrop-blur-md border border-white/15 px-3.5 py-2 text-xs font-bold text-white hover:bg-black/40 transition-colors"
                >
                  <ArrowLeft size={14} /> Catalogue
                </Link>
              </div>
            </div>

            <div className="relative max-w-7xl mx-auto px-4">
              <div className="flex flex-col md:flex-row md:items-end gap-5 md:gap-8 -mt-14 sm:-mt-16 md:-mt-20 pb-8 md:pb-10">
                <div className="relative shrink-0 w-[6.5rem] h-[6.5rem] sm:w-32 sm:h-32 md:w-36 md:h-36 rounded-[1.75rem] md:rounded-[2rem] overflow-hidden ring-[6px] ring-[#F7F5F2] shadow-[0_24px_48px_-20px_rgba(0,0,0,0.45)] bg-white">
                  {vendor.shopLogoUrl ? (
                    <img
                      src={vendor.shopLogoUrl}
                      alt={vendor.shopName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-orange-50 to-emerald-50">
                      <Store size={40} className="text-[#FF6B00]" />
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0 pb-1">
                  <div className="flex flex-wrap items-center gap-2.5 mb-2">
                    <h1 className="text-3xl sm:text-4xl md:text-[2.75rem] font-extrabold tracking-tight text-[#0B0F19] leading-none">
                      {vendor.shopName}
                    </h1>
                    <VendorBadges vendor={vendor} />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#4B5563]">
                    <span className="font-mono text-xs tracking-wide text-gray-500 bg-white/80 border border-black/[0.06] rounded-lg px-2 py-1">
                      {vendor.vendorCode}
                    </span>
                    {placeLabel && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin size={15} className="text-[#FF6B00]" />
                        {placeLabel}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5">
                      <Star size={15} className="text-[#FFC107] fill-[#FFC107]" />
                      <span className="font-bold text-[#0B0F19]">{vendor.rating.toFixed(1)}</span>
                      {vendor.reviewCount != null && vendor.reviewCount > 0 && (
                        <span className="text-gray-500">({vendor.reviewCount} avis)</span>
                      )}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Package size={15} className="text-[#00A651]" />
                      {vendor.totalSales.toLocaleString('fr-FR')} ventes
                    </span>
                  </div>
                </div>

                {products.length > 0 && (
                  <a
                    href="#produits"
                    className="sheen hidden md:inline-flex items-center justify-center px-5 py-3 rounded-2xl bg-[#0B0F19] text-white text-sm font-bold hover:bg-[#FF6B00] transition-colors shrink-0"
                  >
                    Voir les produits
                  </a>
                )}
              </div>
            </div>
          </section>

          <main className="max-w-7xl mx-auto px-4 pb-16 space-y-10">
            {/* ── À propos ─────────────────────────────────────────── */}
            {(vendor.shopDescription || vendor.shopCategory) && (
              <section className="relative overflow-hidden rounded-[2rem] bg-white border border-black/[0.04] shadow-[0_20px_50px_-36px_rgba(15,23,42,0.35)]">
                <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#FF6B00] to-[#00A651]" />
                <div className="p-6 md:p-8 md:grid md:grid-cols-[1.4fr_0.6fr] md:gap-10">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF6B00] mb-2">
                      À propos
                    </p>
                    {vendor.shopDescription ? (
                      <p className="text-[15px] md:text-base text-[#374151] leading-relaxed whitespace-pre-line max-w-3xl">
                        {vendor.shopDescription}
                      </p>
                    ) : (
                      <p className="text-sm text-gray-500">Cette boutique n’a pas encore de description.</p>
                    )}
                  </div>
                  <div className="mt-6 md:mt-0 md:border-l md:border-black/[0.06] md:pl-8 flex flex-col justify-center gap-3">
                    {vendor.shopCategory && (
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-gray-400 mb-2">
                          Spécialité
                        </p>
                        <span className="inline-flex items-center gap-2 rounded-2xl bg-emerald-50 text-[#067A3D] border border-emerald-100 px-3.5 py-2 text-sm font-bold">
                          <Tag size={14} />
                          {vendor.shopCategory}
                        </span>
                      </div>
                    )}
                    <p className="text-xs text-gray-500 leading-relaxed">
                      Commandez en toute confiance — paiements sécurisés et suivi AfriZone.
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* ── Produits ─────────────────────────────────────────── */}
            <section id="produits" className="scroll-mt-24">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF6B00] mb-1">
                    Catalogue
                  </p>
                  <h2 className="text-2xl md:text-3xl font-extrabold text-[#0B0F19]">
                    Produits{' '}
                    <span className="text-[#FF6B00]">({filtered.length})</span>
                  </h2>
                </div>
              </div>

              {categories.length > 1 && (
                <div className="flex gap-2 overflow-x-auto pb-3 mb-5 -mx-1 px-1 scrollbar-thin">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter('')}
                    className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold border transition-colors ${
                      !categoryFilter
                        ? 'bg-[#0B0F19] text-white border-[#0B0F19]'
                        : 'bg-white text-gray-600 border-black/[0.08] hover:border-[#FF6B00]/50'
                    }`}
                  >
                    Tout
                  </button>
                  {categories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategoryFilter(c)}
                      className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold border transition-colors ${
                        categoryFilter === c
                          ? 'bg-[#FF6B00] text-white border-[#FF6B00]'
                          : 'bg-white text-gray-600 border-black/[0.08] hover:border-[#FF6B00]/50'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              )}

              {filtered.length === 0 ? (
                <div className="rounded-[2rem] border border-dashed border-black/10 bg-white/70 px-6 py-16 text-center">
                  <Store size={36} className="mx-auto text-gray-300 mb-3" />
                  <p className="font-bold text-[#1F2937]">Aucun produit pour le moment</p>
                  <p className="text-sm text-gray-500 mt-1">
                    Revenez bientôt — de nouvelles offres arrivent.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 md:gap-5">
                  {filtered.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
            </section>

            <ReviewsSection mode="vendor" targetId={vendor.id} title="Avis sur la boutique" />
          </main>
        </>
      )}

      <Footer />
    </div>
  );
}
