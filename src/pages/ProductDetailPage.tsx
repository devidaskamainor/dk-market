import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Heart, Home, Minus, Plus, ShieldCheck, Star, Truck, Zap } from 'lucide-react';
import { BB_PRODUCTS } from '../data/mockData';
import { Navbar } from '../components/Navbar';
import { Footer } from '../components/Footer';
import { ProductCard } from '../components/ProductCard';
import { useApp } from '../context/AppContext';
import './ProductDetailPage.css';

export const ProductDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const product = BB_PRODUCTS.find((p) => p.id === id) || BB_PRODUCTS[0];

  const [selectedVarId, setSelectedVarId] = useState(product.variants[0].id);
  const [activeTab, setActiveTab] = useState<'about' | 'storage'>('about');

  const { basket, addToBasket, removeFromBasket, savedIds, toggleSaved } = useApp();

  const variant =
    product.variants.find((v) => v.id === selectedVarId) || product.variants[0];

  const discountPct =
    variant.mrp > variant.price
      ? Math.round(((variant.mrp - variant.price) / variant.mrp) * 100)
      : 0;

  const qty =
    basket.find((b) => b.product.id === product.id && b.variant.id === variant.id)
      ?.quantity || 0;

  const isSaved = savedIds.includes(product.id);
  const similar = BB_PRODUCTS.filter(
    (p) => p.categorySlug === product.categorySlug && p.id !== product.id
  ).slice(0, 4);

  return (
    <div className="bb-pd-page">
      <Navbar />

      <main className="bb-container">
        <div className="bb-breadcrumb">
          <Link to="/">
            <Home size={13} /> Home
          </Link>
          <span>/</span>
          <Link to={`/cl/${product.categorySlug}`}>{product.categoryName}</Link>
          <span>/</span>
          <span>{product.name}</span>
        </div>

        <section className="bb-pd-grid">
          <div className="bb-pd-media">
            {discountPct > 0 && <span className="bb-card__off">{discountPct}% OFF</span>}
            <img
              src={product.image}
              alt={`${product.brand} ${product.name}`}
              style={{ objectFit: product.imageFit || 'cover' }}
              onError={(e) => {
                e.currentTarget.src = '/images/product-fallback.svg';
              }}
            />
            <span
              className={`bb-diet bb-pd-diet ${
                product.isVeg ? 'bb-diet--veg' : 'bb-diet--nonveg'
              }`}
            />
          </div>

          <div className="bb-pd-info">
            <div className="bb-pd-brand">{product.brand}</div>
            <h1>
              {product.brand} {product.name}, {variant.label}
            </h1>

            <div className="bb-pd-rating-row">
              <span className="bb-pd-rating">
                {product.rating} <Star size={12} fill="currentColor" />
              </span>
              <span className="bb-pd-rcount">{product.ratingCount} Ratings</span>
              <span className="bb-card__eta">
                <Zap size={12} fill="currentColor" /> {product.deliveryMins} MINS
              </span>
            </div>

            <div className="bb-pd-price-box">
              {variant.mrp > variant.price && (
                <div className="bb-pd-mrp">
                  MRP: <span>₹{variant.mrp.toFixed(2)}</span>
                </div>
              )}
              <div className="bb-pd-price">
                Price: <strong>₹{variant.price.toFixed(2)}</strong>
              </div>
              {discountPct > 0 && (
                <div className="bb-pd-save">
                  You Save: <strong>{discountPct}% OFF</strong> (Inclusive of all taxes)
                </div>
              )}
            </div>

            <div className="bb-pd-packs">
              <h3>Pack Sizes</h3>
              <div className="bb-pd-pack-list">
                {product.variants.map((v) => {
                  const disc =
                    v.mrp > v.price ? Math.round(((v.mrp - v.price) / v.mrp) * 100) : 0;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      className={`bb-pd-pack-card ${
                        variant.id === v.id ? 'is-active' : ''
                      }`}
                      onClick={() => setSelectedVarId(v.id)}
                    >
                      <strong>{v.label}</strong>
                      <span>
                        ₹{v.price.toFixed(2)}
                        {disc > 0 ? ` (${disc}% OFF)` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bb-pd-actions">
              {qty === 0 ? (
                <button
                  type="button"
                  className="bb-pd-add"
                  onClick={() => addToBasket(product, variant)}
                >
                  Add to basket
                </button>
              ) : (
                <div className="bb-pd-stepper">
                  <button
                    type="button"
                    onClick={() => removeFromBasket(product.id, variant.id)}
                    aria-label="Decrease quantity"
                  >
                    <Minus size={16} />
                  </button>
                  <span>{qty} in basket</span>
                  <button
                    type="button"
                    onClick={() => addToBasket(product, variant)}
                    aria-label="Increase quantity"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              )}

              <button
                type="button"
                className={`bb-pd-save-btn ${isSaved ? 'is-saved' : ''}`}
                onClick={() => toggleSaved(product.id)}
              >
                <Heart size={18} fill={isSaved ? '#cc0000' : 'none'} />
                <span>{isSaved ? 'Saved' : 'Save for later'}</span>
              </button>
            </div>

            <div className="bb-pd-perks">
              <div>
                <Truck size={16} /> Express 10-minute delivery available
              </div>
              <div>
                <ShieldCheck size={16} /> 100% Quality Assured by DK Market
              </div>
            </div>
          </div>
        </section>

        {/* Product Details Tabs */}
        <section className="bb-pd-tabs">
          <div className="bb-pd-tab-head">
            <button
              type="button"
              className={activeTab === 'about' ? 'is-active' : ''}
              onClick={() => setActiveTab('about')}
            >
              About the Product
            </button>
            <button
              type="button"
              className={activeTab === 'storage' ? 'is-active' : ''}
              onClick={() => setActiveTab('storage')}
            >
              Storage &amp; Uses
            </button>
          </div>
          <div className="bb-pd-tab-body">
            {activeTab === 'about' ? (
              <p>{product.description}</p>
            ) : (
              <p>
                Store in a cool, dry place or refrigerate fresh produce to preserve crispness
                and natural nutrition. Wash thoroughly before use.
              </p>
            )}
          </div>
        </section>

        {similar.length > 0 && (
          <section className="bb-pd-similar">
            <h2 className="bb-section-title" style={{ marginBottom: 16 }}>
              Similar Products
            </h2>
            <div className="bb-pd-similar-grid">
              {similar.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
        )}
      </main>

      <Footer />
    </div>
  );
};
