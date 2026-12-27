// Money fields are whole poisha. `isSample` marks demo data so it can be removed.

export interface Product {
  id: string;
  code: string; // P-0001
  name: string;
  category: string;
  brand: string;
  unit: string;
  price: number; // default selling price
  avgCost: number; // weighted average buying cost per unit
  stock: number;
  lowLimit: number;
  emoji: string; // stands in for a photo when there is none
  isSample: boolean;
  // Live (database) products only:
  photoPath?: string | null;
  barcode?: string | null;
  supplierId?: string | null;
  archived?: boolean;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
}

export interface StockMovement {
  id: string;
  productId: string;
  kind: string;
  qtyChange: number;
  unitCost: number | null; // poisha
  reason: string | null;
  occurredOn: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  isSample: boolean;
}

export interface SaleLine {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  discount: number; // share of the whole-sale discount
  cost: number; // total buying cost of this line, saved at the time of sale
}

export interface Sale {
  id: string;
  dateKey: string; // Asia/Dhaka date
  customerId: string | null;
  lines: SaleLine[];
  discount: number;
  total: number; // after discount
  paid: number;
  due: number;
  isSample: boolean;
}

export interface ShopState {
  products: Product[];
  customers: Customer[];
  sales: Sale[];
}
