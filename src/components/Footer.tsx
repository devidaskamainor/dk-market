import React from 'react';
import { Link } from 'react-router-dom';
import { CITIES_WE_SERVE } from '../data/mockData';
import { BRAND } from '../config/brand';
import './Footer.css';

export const Footer: React.FC = () => {
  return (
    <footer className="bb-footer">
      <div className="bb-container">
        <div className="bb-footer__top">
          <div className="bb-footer__col">
            <h4>{BRAND.name}</h4>
            <ul>
              <li><Link to="/help">About Us</Link></li>
              <li><Link to="/help">Become A {BRAND.name} Rider</Link></li>
              <li><Link to="/help">In News</Link></li>
              <li><Link to="/help">Green {BRAND.name}</Link></li>
              <li><Link to="/privacy-policy">Privacy Policy</Link></li>
              <li><Link to="/terms">Terms and Conditions</Link></li>
              <li><Link to="/smart-basket">DK Daily</Link></li>
            </ul>
          </div>

          <div className="bb-footer__col">
            <h4>Help</h4>
            <ul>
              <li><Link to="/help">FAQs</Link></li>
              <li><Link to="/help">Contact Us</Link></li>
              <li><Link to="/help">DK Wallet FAQs</Link></li>
              <li><Link to="/help">DK Wallet T&amp;Cs</Link></li>
              <li><Link to="/help">Vendor Connect</Link></li>
            </ul>
          </div>

          <div className="bb-footer__brand-col">
            <Link to="/" className="dk-footer__logo-card" aria-label={BRAND.name}>
              <img src={BRAND.logo} alt={BRAND.name} />
            </Link>
            <p className="dk-footer__tagline">{BRAND.tagline}</p>
            <div className="bb-footer__apps">
              <a href="#play" onClick={(e) => e.preventDefault()}>
                Get it on Google Play
              </a>
              <a href="#ios" onClick={(e) => e.preventDefault()}>
                Download on App Store
              </a>
            </div>
            <div className="bb-footer__socials">
              <a href="#fb" onClick={(e) => e.preventDefault()} aria-label="Facebook">f</a>
              <a href="#ig" onClick={(e) => e.preventDefault()} aria-label="Instagram">ig</a>
              <a href="#tw" onClick={(e) => e.preventDefault()} aria-label="Twitter">x</a>
              <a href="#pin" onClick={(e) => e.preventDefault()} aria-label="Pinterest">p</a>
            </div>
          </div>
        </div>

        <div className="bb-footer__cities">
          <h4>Cities We Serve</h4>
          <p>
            {CITIES_WE_SERVE.map((c, idx) => (
              <React.Fragment key={c}>
                <Link to={`/cl/fruits-vegetables?city=${encodeURIComponent(c)}`}>{c}</Link>
                {idx < CITIES_WE_SERVE.length - 1 && <span> | </span>}
              </React.Fragment>
            ))}
          </p>
        </div>

        <div className="bb-footer__copy">{BRAND.copyright}</div>
      </div>
    </footer>
  );
};
