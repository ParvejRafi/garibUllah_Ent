import Link from "next/link";

export function ComingSoon({ title, stage }: { title: string; stage: string }) {
  return (
    <div className="space-y-4 py-16 text-center">
      <div className="text-6xl">🚧</div>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-lg text-gray-600">এই কাজটি {stage} আসবে। এখনো বানানো হয়নি।</p>
      <Link href="/" className="inline-block text-lg text-blue-700 underline">
        হোমে ফিরুন
      </Link>
    </div>
  );
}
