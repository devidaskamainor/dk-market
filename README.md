# DK Market

A full-stack online grocery shopping platform built with React, TypeScript, Vite, Node.js, and SQLite.

## Features

- **Grocery Storefront & Catalog:** Category browsing, product detail pages, search, cart/basket management, and customer accounts.
- **Razorpay Standard Checkout:** Order creation and HMAC-SHA256 payment signature verification, plus Cash on Delivery (COD) support.
- **Live Order Tracking (`/track-order/:orderId`):** Interactive delivery tracking map powered by Leaflet and OpenStreetMap with step-by-step order timeline and status updates.
- **Automatic PDF Invoices & Email Delivery:** Generates unique `DKM-YYYY-XXXXXX` PDF invoices (using `pdfkit`) when an order is delivered, stores invoice records in SQLite, allows in-app preview/download, and emails the PDF via Resend.
- **AI Shopping Assistant:** Integrated DK Assistant powered by Groq LLM and optional Gnani Vachana speech-to-text / text-to-speech.
- **Admin & Account Dashboards:** Order management, status updates, invoice retry/download, and automated SQLite database backups.

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, React Router, Lucide Icons, Leaflet
- **Backend:** Node.js (`server/index.mjs`), SQLite (`server/db.mjs`)
- **Payments:** Razorpay (`razorpay`)
- **Invoices & Email:** PDFKit (`pdfkit`), Resend API (`server/emailService.mjs`)

## Project Structure

```text
├── public/images/        # Brand logo and product fallback images
├── server/
│   ├── index.mjs         # Backend HTTP/API server
│   ├── db.mjs            # SQLite schema & database helpers
│   ├── storeApi.mjs      # Storefront, auth, orders, payments & invoice endpoints
│   ├── invoiceService.mjs# PDF invoice generation & storage
│   ├── emailService.mjs  # Transactional email delivery via Resend
│   ├── backup.mjs        # SQLite backup utility
│   ├── catalogTools.mjs  # Assistant catalog helpers
│   ├── locationService.mjs
│   └── errorLogger.mjs
└── src/
    ├── components/       # Navbar, Footer, ProductCard, Maps, Modals, DKAssistant
    ├── context/          # AppContext global state
    ├── pages/            # Home, Category, ProductDetail, Basket, Orders, TrackOrder, Account, Admin
    ├── services/         # API client, analytics, speech, error tracking
    └── styles/           # Design tokens and global styles
```

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

Key variables in `.env`:
- `PORT` / `HOST` — Backend server port and host (default `8787`, `0.0.0.0`)
- `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` — Razorpay test or live keys
- `RESEND_API_KEY` / `EMAIL_FROM` — Resend API key and verified sender email
- `GROQ_API_KEY` / `GNANI_API_KEY` — Optional AI assistant & voice keys
- `ADMIN_EMAIL` / `ADMIN_PASSWORD` — Optional initial admin account seed

### 3. Run the application locally

Start the backend API server:

```bash
npm run server
```

In a second terminal, start the Vite frontend dev server:

```bash
npm run dev
```

The frontend runs at `http://localhost:5173` and the backend API runs at `http://localhost:8787`.

## Available Scripts

- `npm run dev` — Start the Vite development server
- `npm run server` — Start the Node.js backend server
- `npm run build` — Type-check and build the frontend for production
- `npm run preview` — Preview the production frontend build
- `npm run db:backup` — Create a backup of the SQLite database
