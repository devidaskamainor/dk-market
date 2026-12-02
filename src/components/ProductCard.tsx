import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Minus, Plus, Zap } from 'lucide-react';
import { Product } from '../data/mockData';
import { useApp } from '../context/AppContext';
import './ProductCard.css';

interface ProductCardProps {
  product: Product;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const [selectedVarId, setSelectedVarId] = useState(product.variants[0].id);
  const { basket, addToBasket, removeFromBasket, savedIds, toggleSaved } = useApp();

  const activeVariant =
    product.variants.find((v) => v.id === selectedVarId) || product.variants[0];

  const discountPct =
    activeVariant.mrp > activeVariant.price
      ? Math.round(((activeVariant.mrp - activeVariant.price) / activeVariant.mrp) * 100)
      : 0;

  const qty =
    basket.find((b) => b.product.id === product.id && b.variant.id === activeVariant.id)
      ?.quantity || 0;

  const isSaved = savedIds.includes(product.id);
  const inStock = product.inStock !== false;

  return (
    <article className="bb-card">
      <Link to={`/pd/${product.id}`} className="bb-card__media">
        {discountPct > 0 && <span className="bb-card__off">{discountPct}% OFF</span>}
        <img
          src={product.image}
          alt={`${product.brand} ${product.name}`}
          loading="lazy"
          style={{ objectFit: product.imageFit || 'cover' }}
          onError={(e) => {
            e.currentTarget.src = '/images/product-fallback.svg';
          }}
        />
        <span
          className={`bb-diet bb-card__diet ${
            product.isVeg ? 'bb-diet--veg' : 'bb-diet--nonveg'
          }`}
        />
      </Link>

      <div className="bb-card__eta-row">
        <span className={`bb-card__stock ${inStock ? 'is-in' : 'is-out'}`}>
          {inStock ? 'In Stock' : 'Out of Stock'}
        </span>
        <span className="bb-card__eta">
          <Zap size={11} fill="currentColor" /> {product.deliveryMins} MINS
        </span>
      </div>

      <div className="bb-card__brand">{product.brand}</div>

      <Link to={`/pd/${product.id}`} className="bb-card__title">
        {product.name}
      </Link>

      <div className="bb-card__pack">
        {product.variants.length > 1 ? (
          <select
            value={activeVariant.id}
            onChange={(e) => setSelectedVarId(e.target.value)}
            aria-label={`Select pack size for ${product.name}`}
          >
            {product.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        ) : (
          <div className="bb-card__pack-static">{activeVariant.label}</div>
        )}
      </div>

      <div className="bb-card__price-row">
        <strong>₹{activeVariant.price.toFixed(2)}</strong>
        {activeVariant.mrp > activeVariant.price && (
          <span>₹{activeVariant.mrp.toFixed(2)}</span>
        )}
      </div>

      {product.harDinSasta && <div className="bb-card__hds">Better Price!</div>}

      <div className="bb-card__actions">
        <button
          type="button"
          className={`bb-save-btn ${isSaved ? 'is-saved' : ''}`}
          onClick={() => toggleSaved(product.id)}
          aria-label={isSaved ? 'Remove from saved' : 'Save for later'}
        >
          <Heart size={16} fill={isSaved ? '#f47b1e' : 'none'} />
        </button>

        {!inStock ? (
          <button type="button" className="bb-add-btn" disabled>
            Unavailable
          </button>
        ) : qty === 0 ? (
          <button
            type="button"
            className="bb-add-btn"
            onClick={() => addToBasket(product, activeVariant)}
          >
            Add
          </button>
        ) : (
          <div className="bb-qty-stepper">
            <button
              type="button"
              onClick={() => removeFromBasket(product.id, activeVariant.id)}
              aria-label="Decrease quantity"
            >
              <Minus size={14} />
            </button>
            <span>{qty}</span>
            <button
              type="button"
              onClick={() => addToBasket(product, activeVariant)}
              aria-label="Increase quantity"
            >
              <Plus size={14} />
            </button>
          </div>
        )}
      </div>
    </article>
  );
};
