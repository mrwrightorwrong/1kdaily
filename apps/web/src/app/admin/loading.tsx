import { BrandLoader } from "@/components/brand/brand-loader";

export default function AdminLoading() {
  return (
    <div className="flex min-h-[70dvh] items-center justify-center">
      <BrandLoader size="md" message="Loading operations…" />
    </div>
  );
}
