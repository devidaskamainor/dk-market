import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronRight,
  ChevronsRight,
  Search,
  ShoppingBasket,
  Zap,
} from 'lucide-react';
import { BB_PRODUCTS, CATEGORIES } from '../data/mockData';
import { BRAND } from '../config/brand';
import { useApp } from '../context/AppContext';
import './Navbar.css';

export const Navbar: React.FC = () => {
  const navigate = useNavigate();
  const { location, setLocationModalOpen, user, setAuthModalOpen, basketCount } = useApp();

  const [query, setQuery] = useState('');
  const [showSuggest, setShowSuggest] = useState(false);
  const [megaOpen, setMegaOpen] = useState(false);
  const [activeCatSlug, setActiveCatSlug] = useState(CATEGORIES[0].slug);

  const megaRef = useRef<HTMLDivElement>(null);

  const activeCategory =
    CATEGORIES.find((c) => c.slug === activeCatSlug) || CATEGORIES[0];

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of BB_PRODUCTS) {
      counts[p.categorySlug] = (counts[p.categorySlug] || 0) + 1;
      const subKey = `${p.categorySlug}::${p.subCategory}`;
      counts[subKey] = (counts[subKey] || 0) + 1;
    }
    return counts;
  }, []);

  useEffect(() => {
    if (!megaOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (megaRef.current && !megaRef.current.contains(e.target as Node)) {
        setMegaOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMegaOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [megaOpen]);

  const suggestions = query.trim()
    ? BB_PRODUCTS.filter(
        (p) =>
          p.name.toLowerCase().includes(query.toLowerCase()) ||
          p.brand.toLowerCase().includes(query.toLowerCase()) ||
          p.categoryName.toLowerCase().includes(query.toLowerCase()) ||
          p.keywords?.some((k) => k.toLowerCase().includes(query.toLowerCase()))
      ).slice(0, 6)
    : [];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggest(false);
    navigate(query.trim() ? `/search?q=${encodeURIComponent(query.trim())}` : '/search');
  };

  const handleCatKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = CATEGORIES[(idx + 1) % CATEGORIES.length];
      setActiveCatSlug(next.slug);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = CATEGORIES[(idx - 1 + CATEGORIES.length) % CATEGORIES.length];
      setActiveCatSlug(prev.slug);
    }
  };

  return (
    <header className="bb-header">
      {/* Top Row */}
      <div className="bb-container bb-header__top">
        <Link to="/" className="bb-logo" aria-label={BRAND.name}>
          <img
            src={BRAND.logo}
            alt={BRAND.name}
            className="dk-logo-img"
          />
        </Link>

        {/* Search Input */}
        <div className="bb-search-wrap">
          <form onSubmit={handleSearch} className="bb-search">
            <Search size={17} className="bb-search__icon" />
            <input
              type="text"
              placeholder="Search for Products, Brands or Categories..."
              value={query}
              onFocus={() => setShowSuggest(true)}
              onBlur={() => setTimeout(() => setShowSuggest(false), 180)}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggest(true);
              }}
            />
          </form>

          {showSuggest && suggestions.length > 0 && (
            <div className="bb-search-suggest">
              {suggestions.map((p) => (
                <Link
                  key={p.id}
                  to={`/pd/${p.id}`}
                  className="bb-suggest-row"
                  onClick={() => setShowSuggest(false)}
                >
                  <img
                    src={p.image}
                    alt={p.name}
                    onError={(e) => {
                      e.currentTarget.src = '/images/product-fallback.svg';
                    }}
                  />
                  <div>
                    <strong>{p.name}</strong>
                    <span>
                      {p.brand} • {p.categoryName} • ₹{p.variants[0].price}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="bb-header__actions">
          <button
            type="button"
            className="bb-loc-pill"
            onClick={() => setLocationModalOpen(true)}
          >
            <span className="bb-loc-pill__eta">
              <Zap size={13} fill="currentColor" /> Delivery in 10 mins
            </span>
            <span className="bb-loc-pill__sub">
              {location.city} - {location.area.split(',')[0]}
            </span>
          </button>

          <button
            type="button"
            className="bb-login-btn"
            onClick={() => setAuthModalOpen(true)}
          >
            {user ? `Hi, ${user.name.split(' ')[0]}` : 'Login/ Sign Up'}
          </button>

          <Link to="/basket" className="bb-basket-btn" aria-label="View Basket">
            <ShoppingBasket size={20} />
            {basketCount > 0 && <span className="bb-basket-badge">{basketCount}</span>}
          </Link>
        </div>
      </div>

      {/* Bottom Category Row */}
      <div className="bb-header__bottom-wrap">
        <div className="bb-container bb-header__bottom">
          <div
            ref={megaRef}
            className="bb-mega-anchor"
            onMouseLeave={() => setMegaOpen(false)}
          >
            <button
              type="button"
              className="bb-cat-btn"
              aria-expanded={megaOpen}
              aria-haspopup="true"
              onClick={() => setMegaOpen((v) => !v)}
              onMouseEnter={() => setMegaOpen(true)}
            >
              <span>
                <small>Shop by</small>
                <strong>Category</strong>
              </span>
              <ChevronDown size={16} />
            </button>

            {megaOpen && (
              <div className="bb-mega-menu" role="menu">
                <div className="bb-mega-menu__left">
                  {CATEGORIES.map((cat, idx) => (
                    <Link
                      key={cat.slug}
                      to={`/cl/${cat.slug}`}
                      className={`bb-mega-cat ${
                        activeCatSlug === cat.slug ? 'is-active' : ''
                      }`}
                      onMouseEnter={() => setActiveCatSlug(cat.slug)}
                      onFocus={() => setActiveCatSlug(cat.slug)}
                      onKeyDown={(e) => handleCatKeyDown(e, idx)}
                      onClick={() => setMegaOpen(false)}
                    >
                      <span>
                        {cat.name}{' '}
                        <small className="bb-mega-count">
                          ({categoryCounts[cat.slug] || 0})
                        </small>
                      </span>
                      <ChevronRight size={14} />
                    </Link>
                  ))}
                </div>
                <div className="bb-mega-menu__right">
                  <h4>
                    {activeCategory.name} ({categoryCounts[activeCategory.slug] || 0})
                  </h4>
                  <ul>
                    {activeCategory.subCategories.map((sub) => (
                      <li key={sub}>
                        <Link
                          to={`/cl/${activeCategory.slug}?sub=${encodeURIComponent(sub)}`}
                          onClick={() => setMegaOpen(false)}
                        >
                          <span>{sub}</span>
                          <small className="bb-mega-count">
                            ({categoryCounts[`${activeCategory.slug}::${sub}`] || 0})
                          </small>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>

          <nav className="bb-quick-links no-scrollbar" aria-label="Quick categories">
            <Link to="/cl/fruits-vegetables">Fruits &amp; Vegetables</Link>
            <Link to="/cl/foodgrains-oil-masala">Atta, Rice &amp; Dal</Link>
            <Link to="/cl/bakery-cakes-dairy">Dairy &amp; Bakery</Link>
            <Link to="/cl/beverages">Tea &amp; Coffee</Link>
            <Link to="/cl/regional-indian">Regional Indian</Link>
            <Link to="/cl/fruits-vegetables" className="bb-quick-more" aria-label="All categories">
              <ChevronsRight size={16} />
            </Link>
          </nav>

          <Link to="/smart-basket" className="bb-smart-pill">
            <span>Smart</span>
            <strong>basket</strong>
          </Link>
        </div>
      </div>
    </header>
  );
};
