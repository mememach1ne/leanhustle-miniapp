import { gatherPage } from '../components/liquid-glass/glass-gather';

/**
 * «В корзину» worked: the page leans in towards the button and a ripple runs
 * out of it (Liquid Glass UI). The button stays live on top. Nothing happens
 * without WebGL2 or under reduced motion.
 */
export function rippleFrom(element: Element | null | undefined) {
  if (!element) return;
  const box = element.getBoundingClientRect();
  gatherPage({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, { keep: element });
}
