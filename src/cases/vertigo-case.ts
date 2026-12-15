// myVertigo 31a663b. The source controller owns every frame, including reduced motion.
import { illustration } from './illustration.js';
import { mountLateralization } from './lateralization-controller.js';

export function showExam(host: HTMLElement, hit: boolean) {
  host.innerHTML = illustration;
  const root = host.querySelector<HTMLDivElement>('.lateralization-visual')!;
  const dispose = mountLateralization(root, 'shift-');
  if (hit) {
    root.querySelector<HTMLButtonElement>('[data-lesson="2"]')!.click();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) root.querySelector<HTMLButtonElement>('#shift-vk-play')!.click();
  }
  return dispose;
}
