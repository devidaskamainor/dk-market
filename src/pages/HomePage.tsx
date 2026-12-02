import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { BB_PRODUCTS, CATEGORIES } from '../data/mockData';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ProductCard } from '../components/ProductCard';
import './HomePage.css';

export const HomePage: React.FC = () => {
  const smartRef = useRef<HTMLDivElement>(null);
  const bestRef = useRef<HTMLDivElement>(null);

  const smartBasketProducts = BB_PRODUCTS.filter((p) => p.section === 'smart-basket');
  const bestSellers = BB_PRODUCTS.filter((p) => p.section === 'best-sellers');
  const featuredProducts = BB_PRODUCTS.filter((p) => p.isFeatured);
  const featRef = useRef<HTMLDivElement>(null);

  const scrollRow = (ref: React.RefObject<HTMLDivElement | null>, dir: -1 | 1) => {
    ref.current?.scrollBy({ left: dir * 560, behavior: 'smooth' });
  };

  return (
    <div className="bb-home">
      <Navbar />

      <main className="bb-container">
        {/* 6-Tile Quick Promo Strip */}
        <section className="bb-promo-strip" aria-label="Quick collections">
          <Link to="/cl/eggs-meat-fish" className="bb-promo-pill">
            EGGS, MEAT
            <br />
            AND FISH
          </Link>
          <Link to="/smart-basket" className="bb-promo-pill bb-promo-pill--navy">
            <span className="bb-neupass-mark">N</span> NEUPASS
          </Link>
          <Link to="/cl/beauty-hygiene" className="bb-promo-pill bb-promo-pill--olive">
            AYURVEDA
          </Link>
          <Link to="/cl/foodgrains-oil-masala" className="bb-promo-pill">
            BUY MORE
            <br />
            SAVE MORE
          </Link>
          <Link to="/cl/snacks-branded-foods" className="bb-promo-pill">
            DEALS
            <br />
            OF THE WEEK
          </Link>
          <Link to="/cl/beverages" className="bb-promo-pill">
            COMBO STORE
          </Link>
        </section>

        {/* My Smart Basket */}
        <section className="bb-home-section">
          <div className="bb-section-head">
            <h1 className="bb-section-title">My Smart Basket</h1>
            <div className="bb-section-actions">
              <Link to="/smart-basket" className="bb-view-all">
                View All
              </Link>
              <div className="bb-arrow-pair">
                <button
                  type="button"
                  className="bb-arrow-btn"
                  onClick={() => scrollRow(smartRef, -1)}
                  aria-label="Previous Smart Basket items"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="bb-arrow-btn"
                  onClick={() => scrollRow(smartRef, 1)}
                  aria-label="Next Smart Basket items"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>

          <div ref={smartRef} className="bb-prod-row no-scrollbar">
            {smartBasketProducts.map((p) => (
              <div key={p.id} className="bb-prod-slide">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>

        {/* Best Sellers */}
        <section className="bb-home-section">
          <div className="bb-section-head">
            <h2 className="bb-section-title">Best Sellers</h2>
            <div className="bb-section-actions">
              <Link to="/cl/fruits-vegetables" className="bb-view-all">
                View All
              </Link>
              <div className="bb-arrow-pair">
                <button
                  type="button"
                  className="bb-arrow-btn"
                  onClick={() => scrollRow(bestRef, -1)}
                  aria-label="Previous Best Sellers"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="bb-arrow-btn"
                  onClick={() => scrollRow(bestRef, 1)}
                  aria-label="Next Best Sellers"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>

          <div ref={bestRef} className="bb-prod-row no-scrollbar">
            {bestSellers.map((p) => (
              <div key={p.id} className="bb-prod-slide">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>

        {/* Top Offers */}
        <section className="bb-home-section">
          <div className="bb-section-head">
            <h2 className="bb-section-title">Top Offers</h2>
          </div>
          <div className="bb-offers-grid">
            <Link to="/cl/fruits-vegetables" className="bb-offer-tile bb-offer-tile--red">
              <span className="bb-offer-tile__tag">DEALS OF THE WEEK</span>
              <strong>Up to 47% OFF</strong>
              <span>Fresh Fruits &amp; Vegetables</span>
            </Link>
            <Link to="/cl/foodgrains-oil-masala" className="bb-offer-tile bb-offer-tile--green">
              <span className="bb-offer-tile__tag">BETTER PRICES</span>
              <strong>Big Pack, Big Savings</strong>
              <span>Atta, Rice, Oil &amp; Ghee</span>
            </Link>
            <Link to="/cl/snacks-branded-foods" className="bb-offer-tile bb-offer-tile--amber">
              <span className="bb-offer-tile__tag">COMBO OFFERS</span>
              <strong>Min 20% OFF</strong>
              <span>Tea, Coffee &amp; Biscuits</span>
            </Link>
            <Link to="/cl/bakery-cakes-dairy" className="bb-offer-tile bb-offer-tile--blue">
              <span className="bb-offer-tile__tag">10 MIN DELIVERY</span>
              <strong>Morning Essentials</strong>
              <span>Milk, Bread, Eggs &amp; Curd</span>
            </Link>
          </div>
        </section>

        {/* Featured Products */}
        <section className="bb-home-section">
          <div className="bb-section-head">
            <h2 className="bb-section-title">Featured Products</h2>
            <div className="bb-section-actions">
              <Link to="/search" className="bb-view-all">
                View All
              </Link>
              <div className="bb-arrow-pair">
                <button
                  type="button"
                  className="bb-arrow-btn"
                  onClick={() => scrollRow(featRef, -1)}
                  aria-label="Previous Featured Products"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="bb-arrow-btn"
                  onClick={() => scrollRow(featRef, 1)}
                  aria-label="Next Featured Products"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>

          <div ref={featRef} className="bb-prod-row no-scrollbar">
            {featuredProducts.map((p) => (
              <div key={p.id} className="bb-prod-slide">
                <ProductCard product={p} />
              </div>
            ))}
          </div>
        </section>

        {/* Shop by Category Grid */}
        <section className="bb-home-section">
          <div className="bb-section-head">
            <h2 className="bb-section-title">Shop by Category</h2>
          </div>
          <div className="bb-cat-grid">
            {CATEGORIES.map((cat) => (
              <Link key={cat.slug} to={`/cl/${cat.slug}`} className="bb-cat-card">
                <div className="bb-cat-card__img">
                  <img
                    src={cat.image}
                    alt={cat.name}
                    loading="lazy"
                    onError={(e) => {
                      e.currentTarget.src = '/images/product-fallback.svg';
                    }}
                  />
                </div>
                <span>{cat.name}</span>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
};
