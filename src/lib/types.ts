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

export interface SaleRecordLine {
  id: string;
  productId: string;
  name: string;
  qty: number;
  unitPrice: number; // poisha
  discount: number; // poisha
  returnedQty: number;
}

/** A sale as shown in the sales history (live mode). */
export interface SaleRecord {
  id: string;
  occurredOn: string;
  customerName: string | null;
  customerPhone: string | null;
  total: number; // poisha
  discount: number;
  paid: number;
  due: number;
  returnedTotal: number;
  refunded: number;
  status: "active" | "cancelled";
  cancelReason: string | null;
  kind: "sale" | "opening"; // opening = old baki from the paper book
  note: string | null;
  lines: SaleRecordLine[];
}

/** One row of the live baki khata (a customer who owes, or has paid before). */
export interface DueRow {
  customerId: string;
  name: string;
  phone: string;
  totalDue: number; // poisha
  oldestUnpaidOn: string | null;
  daysUnpaid: number | null;
  avgDaysToPay: number | null;
  paymentsCount: number;
}

export interface PaymentRecord {
  id: string;
  amount: number; // poisha
  occurredOn: string;
  note: string | null;
}

export interface Summary {
  sales: number; // poisha
  profit: number; // gross profit, before rent and salaries
  cashReceived: number;
  totalDue: number;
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
