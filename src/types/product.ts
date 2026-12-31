import { StaticImageData } from 'next/image';

export interface Product {
  catalogVersion?: string;
  id: string;
  slug?: string;
  name: string;
  description: string;
  price: number | null;
  image: string | StaticImageData;
  groupId?: string;
  category: string;
  stock: number;
  quantity: number;
  brand?: string;
  canPurchase?: boolean;
  reason?: string | null;
  availability?: 'available' | 'on_request' | 'unavailable';
  article?: string | null;
  categoryId?: string;
  categoryPath?: string[];
  gallery?: ProductImage[];
  attributes?: ProductAttribute[];
  characteristics?: Record<string, string>;
}

export interface ProductImage {
  id: string;
  url: string;
  alt: string;
}

export type SavedProduct = Product & { previousPrice?: number };

export type ProductAttribute = {
  definitionId: string;
} & (
  | { type: 'text' | 'enum'; value: string }
  | { type: 'number'; value: number; unit: string | null }
  | { type: 'bool'; value: boolean }
);
