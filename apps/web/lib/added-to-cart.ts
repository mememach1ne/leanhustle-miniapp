import { toast } from '../components/liquid-glass/glass-toast';

/** Glass toast after adding to the cart, with a way to it. */
export function toastAddedToCart(input: {
  title: string;
  size?: string | null;
  quantity: number;
  openCart: () => void;
}) {
  const what = [input.title.slice(0, 48), input.size, input.quantity > 1 ? `${input.quantity} шт.` : null]
    .filter(Boolean)
    .join(' · ');
  toast.success('Добавлено в корзину', {
    description: what,
    action: { label: 'Открыть', onAction: input.openCart },
  });
}
