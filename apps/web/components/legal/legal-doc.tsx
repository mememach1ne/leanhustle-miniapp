import Link from 'next/link';

export interface LegalSection {
  title: string;
  /** Paragraphs; a string starting with «• » is shown as a list item. */
  body: string[];
}

/** Who runs the service — shown in both documents. Fill in legal details here. */
export const LEGAL = {
  service: 'LEAN HUSTLE',
  operator: 'владелец сервиса LEAN HUSTLE',
  bot: '@lh_poizonbot',
  site: 'china.leanhustle.net',
  contact: '@lh_poizonmanager',
  contactUrl: 'https://t.me/lh_poizonmanager',
  edition: '8 декабря 2026 г.',
};

/**
 * A legal document page (/terms, /privacy): readable width on desktop,
 * comfortable text on phones, opens without logging in (AppShell lets
 * these paths through).
 */
export function LegalDoc({
  title,
  intro,
  sections,
  other,
}: {
  title: string;
  intro: string;
  sections: LegalSection[];
  other: { href: string; label: string };
}) {
  return (
    <article className="mx-auto w-full max-w-3xl pb-10 text-[14.5px] leading-[1.6] text-white/80 lg:text-[15px]">
      <p className="font-mono-brand text-[11px] uppercase tracking-[0.18em] text-[var(--accent)]">
        {LEGAL.service}
      </p>
      <h1 className="mt-2 text-[24px] font-extrabold leading-tight text-white lg:text-[32px]">
        {title}
      </h1>
      <p className="mt-2 text-xs text-white/45">Редакция от {LEGAL.edition}</p>
      <p className="mt-5">{intro}</p>

      <ol className="mt-6 space-y-6">
        {sections.map((section, i) => (
          <li key={section.title} className="lg-surface rounded-[22px] p-4 lg:p-6">
            <h2 className="text-[16px] font-bold text-white lg:text-[17px]">
              {i + 1}. {section.title}
            </h2>
            <div className="mt-2.5 space-y-2">
              {section.body.map((p, j) =>
                p.startsWith('• ') ? (
                  <p key={j} className="flex gap-2 pl-1">
                    <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                    <span>{p.slice(2)}</span>
                  </p>
                ) : (
                  <p key={j}>{p}</p>
                ),
              )}
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <Link href={other.href} className="text-[var(--accent)] hover:underline">
          {other.label}
        </Link>
        <a
          href={LEGAL.contactUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-white/60 hover:text-white"
        >
          Вопросы — {LEGAL.contact}
        </a>
      </div>
    </article>
  );
}
