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
  address?: string | null;
  note?: string | null;
}

/** What the shop owes one dealer (money in poisha). */
export interface SupplierBalance {
  supplierId: string;
  name: string;
  phone: string | null;
  bought: number; // goods taken (qty x rate)
  paid: number; // money given
  opening: number; // old paper-book due
  due: number; // opening + bought - paid; negative = paid in advance
  purchasesCount: number;
  lastPurchaseOn: string | null;
  lastPaymentOn: string | null;
}

export interface SupplierPurchase {
  id: string;
  occurredOn: string;
  productName: string;
  unit: string;
  qty: number;
  unitCost: number; // poisha
  total: number; // poisha
  createdAt: string;
}

export interface SupplierEntry {
  id: string;
  kind: "payment" | "opening";
  amount: number; // poisha
  occurredOn: string;
  note: string | null;
  createdAt: string;
}

export interface SupplierNote {
  id: string;
  note: string;
  occurredOn: string;
  createdAt: string;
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
  paidAtSale: number; // cash taken at the counter
  due: number;
  returnedTotal: number;
  refunded: number;
  status: "active" | "cancelled";
  cancelReason: string | null;
  kind: SaleKind;
  note: string | null;
  quickCost: number | null; // quick sale only: buying cost if it was typed (poisha)
  createdAt: string; // ISO time the sale was saved
  lines: SaleRecordLine[];
}

/** sale = products chosen; quick = only the total typed (no stock change); opening = old baki from the paper book. */
export type SaleKind = "sale" | "opening" | "quick";

/** One Dhaka day of sales numbers (poisha). Profit is gross profit, before rent and salaries. */
export interface DayNumbers {
  day: string;
  sales: number;
  profit: number;
  cashReceived: number; // cash at sale + baki collected - refunds
  cashAtSale: number;
  bakiGiven: number;
  collected: number;
  refunded: number;
  returnsValue: number;
  bills: number;
  noCostSales: number; // quick sales with no buying cost: their profit is unknown
}

/** A baki collection, with the customer's name (for the day report). */
export interface DayPayment {
  id: string;
  amount: number; // poisha
  customerName: string;
  note: string | null;
  createdAt: string;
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
