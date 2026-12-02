import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { BB_PRODUCTS, CATEGORIES } from '../data/mockData';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ProductCard } from '../components/ProductCard';
import { useApp } from '../context/AppContext';
import './ExtraPages.css';

export const SearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = searchParams.get('q') || '';
  const [q, setQ] = useState(initial);
  const [catFilter, setCatFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'relevance' | 'priceLow' | 'priceHigh'>('relevance');

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    let list = BB_PRODUCTS.filter((p) => {
      if (catFilter !== 'all' && p.categorySlug !== catFilter) return false;
      if (!term) return true;
      return (
        p.name.toLowerCase().includes(term) ||
        p.brand.toLowerCase().includes(term) ||
        p.categoryName.toLowerCase().includes(term) ||
        p.subCategory.toLowerCase().includes(term) ||
        Boolean(p.keywords?.some((k) => k.toLowerCase().includes(term)))
      );
    });
    if (sortBy === 'priceLow') {
      list = [...list].sort((a, b) => a.variants[0].price - b.variants[0].price);
    } else if (sortBy === 'priceHigh') {
      list = [...list].sort((a, b) => b.variants[0].price - a.variants[0].price);
    }
    return list;
  }, [q, catFilter, sortBy]);

  return (
    <div>
      <Navbar />
      <main className="bb-container bb-extra-main">
        <div className="bb-search-page-bar">
          <Search size={18} />
          <input
            type="text"
            placeholder="Search for fruits, vegetables, dairy, atta, tea, ghee..."
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setSearchParams(e.target.value.trim() ? { q: e.target.value } : {});
            }}
            autoFocus
          />
        </div>

        <div className="bb-search-controls">
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'relevance' | 'priceLow' | 'priceHigh')}
            aria-label="Sort search results"
          >
            <option value="relevance">Sort: Relevance</option>
            <option value="priceLow">Price: Low to High</option>
            <option value="priceHigh">Price: High to Low</option>
          </select>
        </div>

        <h1 className="bb-extra-title">
          {q.trim() ? `Search results for "${q}" (${results.length})` : `All Products (${results.length})`}
        </h1>

        {results.length === 0 ? (
          <div className="bb-cat-empty">
            <h3>No matching products found</h3>
            <p>Try searching for Atta, Tomato, Paneer, Milk, or Coffee, or clear your category filter.</p>
            <button
              type="button"
              className="bb-primary-btn"
              onClick={() => {
                setQ('');
                setCatFilter('all');
                setSearchParams({});
              }}
            >
              Reset Search
            </button>
          </div>
        ) : (
          <div className="bb-extra-grid">
            {results.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
};

export const SmartBasketPage: React.FC = () => {
  const { savedIds } = useApp();
  const smartItems = BB_PRODUCTS.filter(
    (p) => p.section === 'smart-basket' || savedIds.includes(p.id)
  );

  return (
    <div>
      <Navbar />
      <main className="bb-container bb-extra-main">
        <div className="bb-smart-header">
          <div>
            <h1>My Smart Basket</h1>
            <p>Your frequent buys, saved items, and daily essentials in one place.</p>
          </div>
          <Link to="/cl/fruits-vegetables" className="bb-view-all">
            Browse All Categories
          </Link>
        </div>

        {smartItems.length === 0 ? (
          <div className="bb-cat-empty">
            <h3>Your Smart Basket is empty</h3>
            <p>Tap the heart icon on any grocery item to save it here for quick reordering.</p>
            <Link to="/" className="bb-primary-btn">
              Continue Shopping
            </Link>
          </div>
        ) : (
          <div className="bb-extra-grid">
            {smartItems.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
};

const BB_FAQS = [
  {
    q: 'How fast does DK Market deliver?',
    a: 'Select areas enjoy 10-minute express delivery via DK Express, alongside scheduled same-day and next-day slots.',
  },
  {
    q: 'What is Better Prices?',
    a: 'Better Prices offers everyday low rates on fresh vegetables, staples, and household essentials.',
  },
  {
    q: 'How do I change my delivery location?',
    a: 'Click the Delivery in 10 mins location pill in the top header and pick your city or neighborhood.',
  },
];

export const HelpPage: React.FC = () => {
  const [open, setOpen] = useState<number | null>(0);
  const [sent, setSent] = useState(false);

  return (
    <div>
      <Navbar />
      <main className="bb-container bb-extra-main">
        <h1 className="bb-extra-title">DK Market Help &amp; Support</h1>
        <div className="bb-help-grid">
          <div>
            {BB_FAQS.map((f, i) => (
              <div key={f.q} className="bb-faq-item">
                <button type="button" onClick={() => setOpen(open === i ? null : i)}>
                  <span>{f.q}</span>
                  {open === i ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </button>
                {open === i && <p>{f.a}</p>}
              </div>
            ))}
          </div>

          <div className="bb-help-card">
            <h3>Contact Customer Care</h3>
            {sent ? (
              <p className="bb-help-ok">Thank you! Our support team will reach out shortly.</p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSent(true);
                }}
                className="bb-help-form"
              >
                <input type="text" className="bb-modal__input" placeholder="Your Name" required />
                <input type="email" className="bb-modal__input" placeholder="Email Address" required />
                <textarea rows={4} placeholder="How can we help?" required />
                <button type="submit" className="bb-primary-btn">
                  Submit Query
                </button>
              </form>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
};
