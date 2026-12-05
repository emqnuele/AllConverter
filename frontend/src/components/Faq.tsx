import { ChevronDown } from "lucide-react";
import { faqAnswer, type Faq as Item } from "@/seo/catalog";
import { useStore } from "@/state/store";

export default function Faq({ items }: { items: Item[] }) {
  const serverLimit = useStore((s) => s.caps?.max_file_size ?? null);
  if (!items.length) return null;
  return (
    <section className="mt-16" aria-labelledby="faq-title">
      <h2 id="faq-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
        Questions
      </h2>
      <div className="mt-4 divide-y divide-line border-y border-line">
        {items.map((f) => (
          <details key={f.q} className="disclosure group">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[0.95rem] font-medium text-ink-2 hover:text-ink [&::-webkit-details-marker]:hidden">
              {f.q}
              <ChevronDown className="h-4 w-4 shrink-0 text-faint transition-transform duration-200 group-open:rotate-180" aria-hidden />
            </summary>
            <p className="max-w-[62ch] pb-5 text-[0.9rem] leading-relaxed text-mute">{faqAnswer(f.a, serverLimit)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
