import React, { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronUp, EyeOff, Home, SlidersHorizontal } from 'lucide-react';
import { BB_PRODUCTS, CATEGORIES } from '../data/mockData';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ProductCard } from '../components/ProductCard';
import './CategoryPage.css';

type SortMode = 'relevance' | 'popularity' | 'newest' | 'priceLow' | 'priceHigh' | 'discount';
type PriceBand = 'all' | 'under50' | '50to150' | '150to300' | 'above300';

export const CategoryPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeSub = searchParams.get('sub') || '';

  const category = CATEGORIES.find((c) => c.slug === slug) || CATEGORIES[0];

  const [hideFilter, setHideFilter] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('relevance');
  const [brandQuery, setBrandQuery] = useState('');
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [minDiscount, setMinDiscount] = useState<number>(0);
  const [priceBand, setPriceBand] = useState<PriceBand>('all');

  const categoryProducts = useMemo(
    () => BB_PRODUCTS.filter((p) => p.categorySlug === category.slug),
    [category.slug]
  );

  const subCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of categoryProducts) {
      map[p.subCategory] = (map[p.subCategory] || 0) + 1;
    }
    return map;
  }, [categoryProducts]);

  const availableBrands = useMemo(() => {
    const set = new Set(categoryProducts.map((p) => p.brand));
    return Array.from(set).filter((b) =>
      b.toLowerCase().includes(brandQuery.toLowerCase())
    );
  }, [categoryProducts, brandQuery]);

  const filteredProducts = useMemo(() => {
    let list = [...categoryProducts];
    if (activeSub) {
      list = list.filter((p) => p.subCategory === activeSub);
    }
    if (selectedBrands.length > 0) {
      list = list.filter((p) => selectedBrands.includes(p.brand));
    }
    if (minDiscount > 0) {
      list = list.filter((p) => {
        const v = p.variants[0];
        const disc = ((v.mrp - v.price) / v.mrp) * 100;
        return disc >= minDiscount;
      });
    }
    if (priceBand !== 'all') {
      list = list.filter((p) => {
        const price = p.variants[0].price;
        if (priceBand === 'under50') return price < 50;
        if (priceBand === '50to150') return price >= 50 && price <= 150;
        if (priceBand === '150to300') return price > 150 && price <= 300;
        return price > 300;
      });
    }

    if (sortBy === 'popularity') {
      list.sort((a, b) => b.ratingCount - a.ratingCount);
    } else if (sortBy === 'newest') {
      list.sort((a, b) => Number(Boolean(b.isNew)) - Number(Boolean(a.isNew)));
    } else if (sortBy === 'priceLow') {
      list.sort((a, b) => a.variants[0].price - b.variants[0].price);
    } else if (sortBy === 'priceHigh') {
      list.sort((a, b) => b.variants[0].price - a.variants[0].price);
    } else if (sortBy === 'discount') {
      list.sort((a, b) => {
        const da = (a.variants[0].mrp - a.variants[0].price) / a.variants[0].mrp;
        const db = (b.variants[0].mrp - b.variants[0].price) / b.variants[0].mrp;
        return db - da;
      });
    }
    return list;
  }, [categoryProducts, activeSub, selectedBrands, minDiscount, priceBand, sortBy]);

  const toggleBrand = (brand: string) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  return (
    <div className="bb-cat-page">
      <Navbar />

      <main className="bb-container">
        <div className="bb-breadcrumb">
          <Link to="/">
            <Home size={13} /> Home
          </Link>
          <span>/</span>
          <Link to={`/cl/${category.slug}`}>{category.name}</Link>
          {activeSub && (
            <>
              <span>/</span>
              <span>{activeSub}</span>
            </>
          )}
        </div>

        {/* Category Promo Banner */}
        <div className="bb-cat-banner">
          <img
            src={category.image}
            alt={category.name}
            onError={(e) => {
              e.currentTarget.src = '/images/product-fallback.svg';
            }}
          />
          <div className="bb-cat-banner__stripe">Fresh Offers Only For You</div>
        </div>

        <h1 className="bb-cat-heading">
          {activeSub || category.name} <span>({filteredProducts.length})</span>
        </h1>

        <div className="bb-cat-toolbar">
          <button
            type="button"
            className="bb-toolbar-btn"
            onClick={() => setHideFilter((v) => !v)}
          >
            <EyeOff size={15} /> {hideFilter ? 'Show Filter' : 'Hide Filter'}
          </button>

          <div className="bb-sort-wrap">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              aria-label="Sort products"
            >
              <option value="relevance">Relevance</option>
              <option value="popularity">Popularity</option>
              <option value="newest">Newest First</option>
              <option value="priceLow">Price - Low to High</option>
              <option value="priceHigh">Price - High to Low</option>
              <option value="discount">Discount - High to Low</option>
            </select>
            <SlidersHorizontal size={14} />
          </div>
        </div>

        <div className={`bb-cat-layout ${hideFilter ? 'is-full' : ''}`}>
          {!hideFilter && (
            <aside className="bb-sidebar">
              <div className="bb-sidebar-box">
                <h3>Shop by Category</h3>
                <div className="bb-sidebar-cat-active">{category.name}</div>
                <ul className="bb-sidebar-subs">
                  {category.subCategories.map((sub) => (
                    <li key={sub}>
                      <button
                        type="button"
                        className={activeSub === sub ? 'is-active' : ''}
                        onClick={() =>
                          setSearchParams(activeSub === sub ? {} : { sub })
                        }
                      >
                        {sub} ({subCounts[sub] || 0})
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bb-sidebar-box">
                <div className="bb-sidebar-head">
                  <h3>Price Range</h3>
                  <ChevronUp size={16} />
                </div>
                <div className="bb-check-list">
                  {[
                    { label: 'All Prices', val: 'all' },
                    { label: 'Under ₹50', val: 'under50' },
                    { label: '₹50 - ₹150', val: '50to150' },
                    { label: '₹150 - ₹300', val: '150to300' },
                    { label: 'Above ₹300', val: 'above300' },
                  ].map((p) => (
                    <label key={p.val} className="bb-check-row">
                      <input
                        type="radio"
                        name="priceBand"
                        checked={priceBand === p.val}
                        onChange={() => setPriceBand(p.val as PriceBand)}
                      />
                      <span>{p.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="bb-sidebar-box">
                <div className="bb-sidebar-head">
                  <h3>Brands</h3>
                  <ChevronUp size={16} />
                </div>
                <input
                  type="text"
                  className="bb-sidebar-search"
                  placeholder="Search here"
                  value={brandQuery}
                  onChange={(e) => setBrandQuery(e.target.value)}
                />
                <div className="bb-check-list">
                  {availableBrands.map((b) => (
                    <label key={b} className="bb-check-row">
                      <input
                        type="checkbox"
                        checked={selectedBrands.includes(b)}
                        onChange={() => toggleBrand(b)}
                      />
                      <span>{b}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="bb-sidebar-box">
                <div className="bb-sidebar-head">
                  <h3>Discount</h3>
                  <ChevronUp size={16} />
                </div>
                <div className="bb-check-list">
                  {[
                    { label: 'All Discounts', val: 0 },
                    { label: '15% - 25% or more', val: 15 },
                    { label: '25% or more', val: 25 },
                  ].map((d) => (
                    <label key={d.val} className="bb-check-row">
                      <input
                        type="radio"
                        name="disc"
                        checked={minDiscount === d.val}
                        onChange={() => setMinDiscount(d.val)}
                      />
                      <span>{d.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </aside>
          )}

          <section className="bb-cat-grid-area">
            {filteredProducts.length === 0 ? (
              <div className="bb-cat-empty">
                <h3>No products match these filters</h3>
                <button
                  type="button"
                  className="bb-primary-btn"
                  onClick={() => {
                    setSelectedBrands([]);
                    setMinDiscount(0);
                    setPriceBand('all');
                    setSearchParams({});
                  }}
                >
                  Clear All Filters
                </button>
              </div>
            ) : (
              <div className="bb-cat-products">
                {filteredProducts.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
};
