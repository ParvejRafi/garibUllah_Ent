// Content of the public shop website (the page visitors see before login).
// Edit freely: empty values are simply not shown on the website.

export const SHOP_CONTACT = {
  phone: "01717865348", // shows "ফোন করুন" buttons
  whatsapp: "01717865348", // shows a WhatsApp button
  address: "পুটিজুরি জামে মসজিদের কাছে, পুটিজুরি বাজার, বাহুবল, হবিগঞ্জ",
  hours: "প্রতিদিন সকাল ৯টা – রাত ১০টা",
  // Google Maps directions to the shop (tracking parts of the shared link removed).
  mapUrl:
    "https://www.google.com/maps/dir//Putijuri+Bazar,+Bahubal,+Habiganj,+CH37%2BRP5,+Bazar,+Dhaka+-+Sylhet+Hwy,+Putijuri/@24.4092422,91.5696395,15z/data=!4m8!4m7!1m0!1m5!1m1!1s0x375169001070eb27:0xaaa640ad6510ece1!2m2!1d91.5644068!2d24.4044284",
};

export interface Category {
  image: string; // file in public/shop/
  name: string;
  items: string;
}

// What the shop sells. Pictures are free-to-use photos (see public/shop/credits.json).
export const CATEGORIES: Category[] = [
  { image: "fan", name: "ফ্যান", items: "সিলিং ফ্যান, টেবিল ফ্যান, স্ট্যান্ড ফ্যান" },
  { image: "light", name: "লাইট ও বাল্ব", items: "এলইডি বাল্ব, টিউব লাইট, নানা রকম লাইট" },
  { image: "socket", name: "সুইচ, সকেট ও মাল্টিপ্লাগ", items: "ঘরের ওয়্যারিংয়ের জিনিস" },
  { image: "charger", name: "চার্জার ও ক্যাবল", items: "মোবাইল চার্জার, টাইপ-সি ও ইউএসবি ক্যাবল" },
  { image: "headphones", name: "হেডফোন ও ইয়ারফোন", items: "গান শোনা ও কথা বলার জন্য" },
  { image: "speaker", name: "স্পিকার", items: "ব্লুটুথ স্পিকার ও সাউন্ড বক্স" },
  { image: "iron", name: "ইস্ত্রি ও ঘরের যন্ত্র", items: "ইস্ত্রি, রাইস কুকার ও রান্নাঘরের যন্ত্র" },
  { image: "powerbank", name: "পাওয়ার ব্যাংক", items: "বাইরে থাকলেও মোবাইলে চার্জ" },
];

// Where the pictures come from (free photos; CC BY needs the name shown).
export const PHOTO_CREDITS: { creator: string; license: string; source: string }[] = [
  { creator: "MyStockPhotos", license: "CC0", source: "https://www.flickr.com/photos/136375272@N05/48307756567" },
  { creator: "Leeroy", license: "CC0", source: "https://stocksnap.io/photo/lights-bulb-NV8X8WSZJC" },
  { creator: "cogdogblog", license: "CC0", source: "https://www.flickr.com/photos/37996646802@N01/4106215673" },
  { creator: "Abdulla Al Muhairi", license: "CC0", source: "https://www.flickr.com/photos/57866029@N00/52459692877" },
  { creator: "অজানা", license: "CC0", source: "https://www.rawpixel.com/image/5975218/closeup-black-bluetooth-speaker" },
  { creator: "comedy_nose", license: "Public Domain", source: "https://www.flickr.com/photos/23408922@N07/4120936406" },
  { creator: "অজানা", license: "CC0", source: "https://www.rawpixel.com/image/5923136/photo-image-phone-public-domain-white" },
  { creator: "Logant547", license: "CC BY 4.0", source: "https://commons.wikimedia.org/wiki/File:USB-C_cable_connected_to_a_powerbank.jpg" },
];

// Short promises shown under the products. Keep them true for the shop.
export const PROMISES: { title: string; text: string }[] = [
  { title: "ঘরের সব ইলেকট্রিক জিনিস এক দোকানে", text: "ফ্যান, লাইট, তার, সুইচ থেকে চার্জার আর হেডফোন — আলাদা আলাদা দোকানে ঘুরতে হবে না।" },
  { title: "দেখে, বুঝে কিনুন", text: "কোন জিনিস আপনার কাজে লাগবে, দোকানে এসে জিজ্ঞেস করুন। আমরা বুঝিয়ে বলব।" },
  { title: "ন্যায্য দাম", text: "দাম জানতে দোকানে আসুন বা ফোন করুন।" },
];
