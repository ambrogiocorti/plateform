import type { Cents } from "@plateform/domain";

export interface VariantOption {
  id: string;
  name: string;
  surcharge: Cents;
}

export interface VariantGroup {
  id: string;
  name: string;
  /** Minimum and maximum options to choose (1/1 = single choice, required). */
  min: number;
  max: number;
  options: VariantOption[];
}

export interface Product {
  id: string;
  name: string;
  categoryId: string;
  price: Cents;
  allergens: string[];
  variantGroups: VariantGroup[];
  removable: string[];
  /** Counted portions left in this shift; null = not counted. */
  remaining: number | null;
  soldOut: boolean;
  /** Default course ("uscita") for this product. */
  course: number;
}

export interface Category {
  id: string;
  name: string;
}

export interface Catalog {
  categories: Category[];
  products: Product[];
}

export interface TableContext {
  tableLabel: string;
  billName: string;
  covers: number;
  courses: number;
}
