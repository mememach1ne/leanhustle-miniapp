import { CardDecor } from '../season/card-decor';

export function SectionCard({
  children,
  className = '',
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={['lg-surface season-cap rounded-[24px] p-4', className].join(' ')}
      style={style}
    >
      {children}
      {/* Last child, so `space-y-*` and :first-child styles of the content stay as they were. */}
      <CardDecor />
    </div>
  );
}
