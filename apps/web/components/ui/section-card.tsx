import { CardDecor } from '../season/card-decor';

export function SectionCard({
  children,
  className = '',
  style,
  decor = true,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  /** Seasonal decoration on the top edge (off for cards that clip it or have their own). */
  decor?: boolean;
}) {
  return (
    <div
      className={['lg-surface season-cap rounded-[24px] p-4', className].join(' ')}
      style={style}
    >
      {children}
      {/* Last child, so `space-y-*` and :first-child styles of the content stay as they were. */}
      {decor ? <CardDecor /> : null}
    </div>
  );
}
