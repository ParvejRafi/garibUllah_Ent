import type { Metadata } from "next";
import { ShopFront } from "@/components/ShopFront";
import { SHOP_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: `${SHOP_NAME} — ইলেকট্রিক ও ইলেকট্রনিক্সের দোকান`,
  description: "ফ্যান, লাইট, সুইচ-সকেট, চার্জার, হেডফোন, স্পিকার আর ঘরের দরকারি যন্ত্র — সব এক জায়গায়।",
};

export default function ShopPage() {
  return <ShopFront />;
}
