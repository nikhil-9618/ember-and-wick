import Image from "next/image";
import Link from "next/link";
import { formatMoney } from "@/lib/money";
import type { ProductListItem } from "@/lib/services/catalog";

export function ProductCard({ product, priority = false }: { product: ProductListItem; priority?: boolean }) {
  const onSale = product.compareAtPrice !== null && product.compareAtPrice > product.price;
  const soldOut = product.totalStock === 0;
  const lowStock = !soldOut && product.totalStock <= 6;

  return (
    <article className="group m-lift">
      <Link href={`/products/${product.slug}`} className="block">
        <div className="m-zoom relative aspect-4/3 overflow-hidden bg-[#171310]">
          {product.imageUrl ? (
            <Image
              src={product.imageUrl}
              alt={product.imageAlt ?? product.name}
              fill
              sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
              priority={priority}
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-sand/70">Image coming soon</div>
          )}

          <div className="absolute left-3 top-3 flex flex-col gap-1">
            {soldOut ? (
              <span className="bg-ink/90 px-2 py-1 text-[0.625rem] uppercase tracking-[0.12em] text-ivory">
                Sold out
              </span>
            ) : null}
            {lowStock ? (
              <span className="bg-clay px-2 py-1 text-[0.625rem] uppercase tracking-[0.12em] text-ivory">
                Only {product.totalStock} left
              </span>
            ) : null}
            {onSale ? (
              <span className="bg-ivory px-2 py-1 text-[0.625rem] uppercase tracking-[0.12em] text-ink">
                On offer
              </span>
            ) : null}
          </div>
        </div>

        <div className="mt-4 space-y-1 transition-colors duration-200">
          <p className="eyebrow">{product.categoryName ?? "Candles"}</p>
          <h3 className="text-lg leading-snug transition-colors duration-200 group-hover:text-ivory">{product.name}</h3>
          {product.tagline ? <p className="text-sm text-sand/70">{product.tagline}</p> : null}
          <p className="flex items-baseline gap-2 pt-1 text-sm">
            <span>{formatMoney(product.price)}</span>
            {onSale ? (
              <span className="text-xs text-sand/70 line-through">{formatMoney(product.compareAtPrice!)}</span>
            ) : null}
            {product.variantCount > 1 ? (
              <span className="text-xs text-sand/70">· {product.variantCount} sizes</span>
            ) : null}
          </p>
        </div>
      </Link>
    </article>
  );
}
