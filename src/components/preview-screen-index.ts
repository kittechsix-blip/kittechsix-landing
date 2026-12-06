import { type PreviewShot } from '../data/previews.js';

export function screenIndex(shots: PreviewShot[]): HTMLElement {
  const section = document.createElement('section');
  section.className = 'preview-screen-index';
  section.innerHTML = '<h2>Find a screen by name</h2><label>Find a screen <input type="search" autocomplete="off"></label><figure hidden><img alt=""><figcaption></figcaption></figure><p role="status"></p><div class="preview-examples" role="group" aria-label="Matching captions"></div>';
  const field = section.querySelector('input')!;
  const matches = section.querySelector<HTMLElement>('[role=group]')!;
  const figure = section.querySelector('figure')!;
  const caption = figure.querySelector('figcaption')!;
  const img = figure.querySelector('img')!;
  function filter(): void {
    const query = field.value.trim().toLowerCase();
    const found = shots.filter(shot => shot.caption.toLowerCase().includes(query));
    matches.replaceChildren();
    figure.hidden = found.length === 0;
    section.querySelector('[role=status]')!.textContent = found.length ? '' : 'No matching screens.';
    const buttons = found.map(shot => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = shot.caption;
      button.onclick = () => {
        img.src = shot.src;
        caption.textContent = shot.caption;
        for (const option of buttons) option.setAttribute('aria-pressed', String(option === button));
      };
      matches.append(button);
      return button;
    });
    buttons[0]?.click();
  }
  field.oninput = filter;
  filter();
  return section;
}
