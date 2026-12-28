# তথ্য ফিরিয়ে আনা (রিস্টোর)

যখন লাগবে: Supabase প্রজেক্ট মুছে গেছে বা তথ্য নষ্ট হয়েছে। রিস্টোর সবসময় **একদম নতুন, ফাঁকা** Supabase প্রজেক্টে করা হয়। পুরোনোটার উপর নয়।

দরকার: ব্যাকআপ ফাইল (`backup.sql.gz.enc`), ব্যাকআপ পাসওয়ার্ড, আর এই প্রজেক্টের কোড (git clone করা)।

## ধাপ

1. **নতুন Supabase প্রজেক্ট** বানান (ফ্রি)। Authentication → Sign In / Providers-এ "Allow new users to sign up" **বন্ধ** করুন।
2. **SQL Editor**-এ `supabase/migrations` ফোল্ডারের ফাইলগুলো ক্রমে (0001, 0002, 0003 … শেষ পর্যন্ত) একটা একটা করে পেস্ট করে Run করুন।
3. **Authentication → Users → Add user** দিয়ে আপনার ইমেইল ও পাসওয়ার্ডে লগইন বানান।
4. নিজের কম্পিউটারে প্রজেক্ট ফোল্ডারে PowerShell খুলে লিখুন (নিজের মান বসিয়ে):

   ```
   $env:RESTORE_DB_URL = "নতুন প্রজেক্টের Session pooler connection string"
   $env:BACKUP_PASSPHRASE = "ব্যাকআপ পাসওয়ার্ড"
   npm run restore -- "C:\Downloads\backup.sql.gz.enc"
   ```

   শেষে `✅ রিস্টোর শেষ` আসবে। "ডাটাবেস ফাঁকা নয়" এলে ধাপ ১ থেকে নতুন প্রজেক্টে করুন।
5. **নতুন লগইনকে দোকানের সাথে যুক্ত করুন।** SQL Editor-এ এটা চালান (ইমেইল নিজেরটা বসান):

   ```sql
   insert into public.shop_members (shop_id, user_id, role)
   select s.id, u.id, 'owner'
   from public.shops s, auth.users u
   where u.email = 'আপনার-ইমেইল@example.com';
   ```
6. **ঠিক আছে কি না দেখুন:** SQL Editor-এ `select * from public.stock_mismatches();` চালান। কিছু না এলে স্টক ঠিক আছে।
7. অ্যাপের `.env.local` ও Cloudflare-এর `NEXT_PUBLIC_SUPABASE_URL` আর `NEXT_PUBLIC_SUPABASE_KEY` নতুন প্রজেক্টের মান দিয়ে বদলান, তারপর আবার deploy করুন।
8. GitHub secret `SUPABASE_DB_URL` নতুন প্রজেক্টের মান দিয়ে বদলান, যাতে রাতের ব্যাকআপ নতুনটার জন্য চলে।

## আমাদের পরীক্ষা

এই পুরো পথটা (ব্যাকআপ নেওয়া → পাসওয়ার্ড দিয়ে বন্ধ করা → খুলে ফাঁকা ডাটাবেসে রিস্টোর → নতুন লগইন) স্বয়ংক্রিয় টেস্টে চালানো হয়েছে (`src/lib/restore.test.ts`)। টেস্টে প্রতিটা টেবিলের সারির সংখ্যা, স্টক, গড় কেনা দাম, বিক্রি, লাভ, নগদ ও বাকির সংখ্যা আগের সাথে হুবহু মিলেছে। ছবি রিস্টোর হয় না।

আটকে গেলে আমাকে বলুন, কোন ধাপে কী লেখা এসেছে পাঠান। পাসওয়ার্ড বা connection string পাঠাবেন না।
