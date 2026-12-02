import { EXTRA_PRODUCTS } from './catalogExtra.ts';

export interface PackVariant {
  id: string;
  label: string;
  price: number;
  mrp: number;
}

export interface Product {
  id: string;
  brand: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  subCategory: string;
  isVeg: boolean;
  deliveryMins: number;
  harDinSasta?: boolean;
  inStock?: boolean;
  isFeatured?: boolean;
  isNew?: boolean;
  keywords?: string[];
  rating: number;
  ratingCount: number;
  image: string;
  imageFit?: 'cover' | 'contain';
  description: string;
  variants: PackVariant[];
  section?: 'smart-basket' | 'best-sellers' | 'featured';
}

export interface CategoryNode {
  slug: string;
  name: string;
  subCategories: string[];
  image: string;
}

export const CATEGORIES: CategoryNode[] = [
  {
    slug: 'fruits-vegetables',
    name: 'Fruits & Vegetables',
    subCategories: [
      'Fruits',
      'Vegetables',
      'Leafy Vegetables & Herbs',
      'Exotic Fruits & Vegetables',
    ],
    image: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'foodgrains-oil-masala',
    name: 'Foodgrains, Oil & Masala',
    subCategories: [
      'Atta, Flours & Sooji',
      'Rice & Rice Products',
      'Dals & Pulses',
      'Edible Oils & Ghee',
      'Masalas & Spices',
      'Dry Fruits & Nuts',
    ],
    image: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'bakery-cakes-dairy',
    name: 'Bakery, Cakes & Dairy',
    subCategories: [
      'Breads & Bakery',
      'Dairy & Milk',
      'Paneer, Cheese & Butter',
      'Ice Cream & Desserts',
    ],
    image: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'beverages',
    name: 'Beverages',
    subCategories: [
      'Water & Soda',
      'Soft Drinks & Juices',
      'Tea & Coffee',
      'Health & Energy Drinks',
    ],
    image: 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'snacks-branded-foods',
    name: 'Snacks & Branded Foods',
    subCategories: [
      'Chips & Namkeen',
      'Biscuits & Chocolates',
      'Noodles, Pasta & Instant Meals',
      'Breakfast & Spreads',
    ],
    image: 'https://images.unsplash.com/photo-1621939514649-280e2ee25f60?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'eggs-meat-fish',
    name: 'Eggs, Meat & Fish',
    subCategories: [
      'Eggs',
      'Chicken & Mutton',
      'Fish & Seafood',
    ],
    image: 'https://images.unsplash.com/photo-1587486913049-53fc88980cfc?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'beauty-hygiene',
    name: 'Beauty & Hygiene',
    subCategories: [
      'Bath, Hair & Oral Care',
      'Skin & Sun Care',
      'Grooming & Hygiene',
    ],
    image: 'https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'cleaning-household',
    name: 'Cleaning & Household',
    subCategories: [
      'Laundry & Dishwash',
      'Cleaners & Disinfectants',
      'Kitchen Wraps & Disposables',
      'Repellents & Tools',
    ],
    image: 'https://images.unsplash.com/photo-1583947215259-38e31be8751f?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'baby-care',
    name: 'Baby Care',
    subCategories: [
      'Baby Food & Cereal',
      'Diapers & Wipes',
      'Baby Bath & Feeding',
    ],
    image: 'https://images.unsplash.com/photo-1515488042361-ee00e0ddd4e4?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'pooja-needs',
    name: 'Pooja Needs',
    subCategories: [
      'Incense, Camphor & Diyas',
      'Pooja Oils & Essentials',
    ],
    image: 'https://images.unsplash.com/photo-1604608672516-f1b9b1d37076?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'kitchen-dining',
    name: 'Kitchen & Dining',
    subCategories: [
      'Storage & Lunch Boxes',
      'Bottles, Foil & Disposables',
    ],
    image: 'https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=400&q=80',
  },
  {
    slug: 'regional-indian',
    name: 'Regional Indian Products',
    subCategories: [
      'Millets & Regional Flours',
      'Batters & Appalam',
      'Pickles, Papad & Filter Coffee',
    ],
    image: 'https://images.unsplash.com/photo-1630383249896-424e482df921?auto=format&fit=crop&w=400&q=80',
  },
];

export const BB_LOCATIONS = [
  { id: 'blr-1', city: 'Bangalore', area: 'Koramangala 4th Block, 560034' },
  { id: 'blr-2', city: 'Bangalore', area: 'Indiranagar 100ft Road, 560038' },
  { id: 'blr-3', city: 'Bangalore', area: 'HSR Layout Sector 2, 560102' },
  { id: 'mum-1', city: 'Mumbai', area: 'Bandra West, 400050' },
  { id: 'del-1', city: 'Delhi', area: 'Connaught Place, 110001' },
  { id: 'hyd-1', city: 'Hyderabad', area: 'Jubilee Hills, 500033' },
];

const BASE_PRODUCTS: Product[] = [
  {
    id: 'bb-coriander',
    brand: 'fresho!',
    name: 'Coriander Leaves Without Roots',
    categorySlug: 'fruits-vegetables',
    categoryName: 'Fruits & Vegetables',
    subCategory: 'Leafy Vegetables & Herbs',
    isVeg: true,
    deliveryMins: 10,
    harDinSasta: true,
    inStock: true,
    isFeatured: true,
    keywords: ['dhania', 'cilantro', 'herbs'],
    rating: 4.3,
    ratingCount: 1840,
    image: 'https://images.unsplash.com/photo-1588879460618-9249e7d947d1?auto=format&fit=crop&w=450&q=80',
    description: 'Freshly harvested aromatic green coriander leaves, cleaned and sorted without roots for effortless cooking.',
    section: 'smart-basket',
    variants: [
      { id: 'v-100g', label: '100 g', price: 28, mrp: 48 },
      { id: 'v-250g', label: '250 g', price: 65, mrp: 118 },
      { id: 'v-500g', label: '500 g', price: 123.5, mrp: 232.5 },
    ],
  },
  {
    id: 'bb-carrot',
    brand: 'fresho!',
    name: 'Carrot - Orange',
    categorySlug: 'fruits-vegetables',
    categoryName: 'Fruits & Vegetables',
    subCategory: 'Vegetables',
    isVeg: true,
    deliveryMins: 10,
    inStock: true,
    keywords: ['gajar', 'ooty carrot', 'salad'],
    rating: 4.4,
    ratingCount: 3120,
    image: 'https://images.unsplash.com/photo-1598170845058-32b9d6a5da37?auto=format&fit=crop&w=450&q=80',
    description: 'Crunchy, naturally sweet Ooty orange carrots rich in beta-carotene and vitamin A.',
    section: 'smart-basket',
    variants: [
      { id: 'v-250g', label: '250 g', price: 8.8, mrp: 11 },
      { id: 'v-500g', label: '500 g', price: 17, mrp: 22 },
      { id: 'v-1kg', label: '1 kg', price: 33, mrp: 44 },
    ],
  },
  {
    id: 'bb-tomato',
    brand: 'fresho!',
    name: 'Local Tomato - Premium',
    categorySlug: 'fruits-vegetables',
    categoryName: 'Fruits & Vegetables',
    subCategory: 'Vegetables',
    isVeg: true,
    deliveryMins: 10,
    harDinSasta: true,
    inStock: true,
    keywords: ['tamatar', 'tomatoes'],
    rating: 4.2,
    ratingCount: 5400,
    image: 'https://images.unsplash.com/photo-1546094096-0df4bcaaa337?auto=format&fit=crop&w=450&q=80',
    description: 'Farm-fresh juicy local tomatoes ideal for daily curries, chutneys, and tangy gravies.',
    section: 'smart-basket',
    variants: [
      { id: 'v-500g', label: '500 g', price: 16, mrp: 20 },
      { id: 'v-1kg', label: '1 kg', price: 29.6, mrp: 37 },
      { id: 'v-5kg', label: '5 kg', price: 145, mrp: 185 },
    ],
  },
  {
    id: 'bb-potato',
    brand: 'fresho!',
    name: 'Potato',
    categorySlug: 'fruits-vegetables',
    categoryName: 'Fruits & Vegetables',
    subCategory: 'Vegetables',
    isVeg: true,
    deliveryMins: 10,
    inStock: true,
    keywords: ['aloo', 'potatoes'],
    rating: 4.5,
    ratingCount: 7210,
    image: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&w=450&q=80',
    description: 'Thin-skinned, firm, and earthy staple potatoes sorted for consistent size and freshness.',
    section: 'smart-basket',
    variants: [
      { id: 'v-1kg', label: '1 kg', price: 28, mrp: 35 },
      { id: 'v-2kg', label: '2 kg', price: 54, mrp: 70 },
      { id: 'v-5kg', label: '5 kg', price: 132, mrp: 170 },
    ],
  },
  {
    id: 'bb-onion',
    brand: 'fresho!',
    name: 'Onion',
    categorySlug: 'fruits-vegetables',
    categoryName: 'Fruits & Vegetables',
    subCategory: 'Vegetables',
    isVeg: true,
    deliveryMins: 10,
    harDinSasta: true,
    inStock: true,
    keywords: ['pyaz', 'kanda', 'onions'],
    rating: 4.3,
    ratingCount: 8910,
    image: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?auto=format&fit=crop&w=450&q=80',
    description: 'Pungent, crisp red onions sourced directly from Nashik farms.',
    section: 'best-sellers',
    variants: [
      { id: 'v-1kg', label: '1 kg', price: 48, mrp: 65 },
      { id: 'v-2kg', label: '2 kg', price: 94, mrp: 128 },
      { id: 'v-5kg', label: '5 kg', price: 231.2, mrp: 289 },
    ],
  },
  {
    id: 'bb-nandini-milk',
    brand: 'Nandini',
    name: 'GoodLife Toned Milk',
    categorySlug: 'bakery-cakes-dairy',
    categoryName: 'Bakery, Cakes & Dairy',
    subCategory: 'Dairy & Milk',
    isVeg: true,
    deliveryMins: 10,
    inStock: true,
    isFeatured: true,
    keywords: ['milk', 'toned milk', 'dairy'],
    rating: 4.7,
    ratingCount: 9400,
    image: 'https://images.unsplash.com/photo-1550583724-b2692b85b150?auto=format&fit=crop&w=450&q=80',
    description: 'UHT-treated pure toned milk with zero preservatives and rich calcium.',
    section: 'best-sellers',
    variants: [
      { id: 'v-500ml', label: '500 ml', price: 27, mrp: 29 },
      { id: 'v-1l', label: '1 L', price: 54, mrp: 58 },
    ],
  },
  {
    id: 'bb-ghee',
    brand: 'Nandini',
    name: 'Pure Cow Ghee',
    categorySlug: 'foodgrains-oil-masala',
    categoryName: 'Foodgrains, Oil & Masala',
    subCategory: 'Edible Oils & Ghee',
    isVeg: true,
    deliveryMins: 10,
    harDinSasta: true,
    inStock: true,
    isFeatured: true,
    keywords: ['ghee', 'cow ghee', 'tuppa'],
    rating: 4.8,
    ratingCount: 4120,
    image: 'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=450&q=80',
    description: 'Traditional granular aroma pure cow ghee made from fresh cream.',
    section: 'best-sellers',
    variants: [
      { id: 'v-200ml', label: '200 ml', price: 145, mrp: 165 },
      { id: 'v-500ml', label: '500 ml', price: 335, mrp: 380 },
      { id: 'v-1l', label: '1 L', price: 650, mrp: 740 },
    ],
  },
  {
    id: 'bb-tea',
    brand: 'Tata Tea',
    name: 'Gold Care Rich Aroma Tea',
    categorySlug: 'beverages',
    categoryName: 'Beverages',
    subCategory: 'Tea & Coffee',
    isVeg: true,
    deliveryMins: 10,
    inStock: true,
    keywords: ['chai', 'tea powder', 'assam tea'],
    rating: 4.6,
    ratingCount: 3890,
    image: 'https://images.unsplash.com/photo-1561336313-0bd5e0b27ec8?auto=format&fit=crop&w=450&q=80',
    description: 'Assam CTC tea blended with 15% gently rolled long leaves for rich aroma and taste.',
    section: 'best-sellers',
    variants: [
      { id: 'v-250g', label: '250 g', price: 142, mrp: 165 },
      { id: 'v-500g', label: '500 g', price: 275, mrp: 320 },
      { id: 'v-1kg', label: '1 kg', price: 520, mrp: 610 },
    ],
  },
  {
    id: 'bb-avocado',
    brand: 'fresho!',
    name: 'Imported Hass Avocado',
    categorySlug: 'fruits-vegetables',
    categoryName: 'Fruits & Vegetables',
    subCategory: 'Exotic Fruits & Vegetables',
    isVeg: true,
    deliveryMins: 10,
    inStock: true,
    isFeatured: true,
    keywords: ['avocado', 'guacamole', 'exotic'],
    rating: 4.5,
    ratingCount: 920,
    image: 'https://images.unsplash.com/photo-1523049673857-eb18f1d7b578?auto=format&fit=crop&w=450&q=80',
    description: 'Creamy, nutrient-dense Hass avocados perfect for guacamole, salads, and sourdough toast.',
    variants: [
      { id: 'v-1pc', label: '1 pc (180 g)', price: 99, mrp: 135 },
      { id: 'v-2pc', label: '2 pcs (360 g)', price: 185, mrp: 250 },
    ],
  },
  {
    id: 'bb-eggs',
    brand: 'fresho!',
    name: 'Farm Fresh White Eggs',
    categorySlug: 'eggs-meat-fish',
    categoryName: 'Eggs, Meat & Fish',
    subCategory: 'Eggs',
    isVeg: false,
    deliveryMins: 10,
    inStock: true,
    keywords: ['eggs', 'anda', 'protein'],
    rating: 4.4,
    ratingCount: 5120,
    image: 'https://images.unsplash.com/photo-1587486913049-53fc88980cfc?auto=format&fit=crop&w=450&q=80',
    description: 'Hygienically cleaned, high-protein farm-fresh white eggs.',
    variants: [
      { id: 'v-6pcs', label: '6 pcs', price: 52, mrp: 60 },
      { id: 'v-12pcs', label: '12 pcs', price: 98, mrp: 118 },
      { id: 'v-30pcs', label: '30 pcs', price: 235, mrp: 280 },
    ],
  },
  {
    id: 'bb-cookies',
    brand: 'Britannia',
    name: 'Good Day Cashew Cookies',
    categorySlug: 'snacks-branded-foods',
    categoryName: 'Snacks & Branded Foods',
    subCategory: 'Biscuits & Chocolates',
    isVeg: true,
    deliveryMins: 10,
    harDinSasta: true,
    inStock: true,
    keywords: ['biscuits', 'cookies', 'snacks'],
    rating: 4.5,
    ratingCount: 2450,
    image: 'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?auto=format&fit=crop&w=450&q=80',
    description: 'Crispy buttery biscuits studded with crunchy cashew nuts.',
    variants: [
      { id: 'v-200g', label: '200 g', price: 38, mrp: 45 },
      { id: 'v-600g', label: '600 g (Family Pack)', price: 105, mrp: 130 },
    ],
  },
  {
    id: 'bb-banana',
    brand: 'fresho!',
    name: 'Yelakki Banana',
    categorySlug: 'fruits-vegetables',
    categoryName: 'Fruits & Vegetables',
    subCategory: 'Fruits',
    isVeg: true,
    deliveryMins: 10,
    inStock: true,
    keywords: ['kela', 'banana', 'fruits'],
    rating: 4.6,
    ratingCount: 4300,
    image: 'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?auto=format&fit=crop&w=450&q=80',
    description: 'Sweet, bite-sized Yelakki bananas rich in potassium and natural energy.',
    variants: [
      { id: 'v-500g', label: '500 g', price: 49, mrp: 62 },
      { id: 'v-1kg', label: '1 kg', price: 92, mrp: 118 },
    ],
  },
];

export const BB_PRODUCTS: Product[] = [...BASE_PRODUCTS, ...EXTRA_PRODUCTS];

export const CITIES_WE_SERVE = [
  'Bangalore', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune', 'Kolkata', 'Ahmedabad',
  'Jaipur', 'Chandigarh Tricity', 'Lucknow', 'Kochi', 'Coimbatore', 'Indore', 'Surat',
  'Nagpur', 'Patna', 'Bhopal', 'Mysore', 'Mangalore', 'Visakhapatnam', 'Bhubaneswar',
  'Guwahati', 'Agra', 'Ajmer', 'Aligarh', 'Allahabad', 'Amritsar', 'Vadodara', 'Varanasi',
];
