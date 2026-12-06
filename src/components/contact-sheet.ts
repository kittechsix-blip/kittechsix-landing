import { PREVIEWS, type PreviewShot } from '../data/previews.js';

export function contactSheet(): HTMLElement {
  const section = document.createElement('section');
  section.className = 'preview-sheet';
  section.innerHTML = '<h2>Contact sheet</h2><p>Choose a screen to enlarge it.</p>';
  for (const [id, name] of [['mymedkitt', 'myMedKitt'], ['myvertigoapp', 'my-vertigo-app']]) {
    const shots = PREVIEWS[id];
    const heading = document.createElement('h3');
    heading.textContent = name;
    const grid = document.createElement('div');
    grid.className = 'preview-sheet-grid';
    shots.forEach((shot, i) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      const img = document.createElement('img');
      img.src = shot.src;
      img.alt = '';
      img.loading = 'lazy';
      tile.append(img, document.createTextNode(shot.caption));
      tile.addEventListener('click', () => openScreen(section, tile, shots, i, name));
      grid.append(tile);
    });
    const launch = document.createElement('a');
    launch.className = 'hub-link';
    launch.href = '#/projects/' + id;
    launch.textContent = 'Preview ' + name;
    section.append(heading, grid, launch);
  }
  return section;
}

function openScreen(section: HTMLElement, opener: HTMLElement, shots: PreviewShot[], index: number, name: string): void {
  const dialog = document.createElement('dialog');
  dialog.className = 'preview-sheet-dialog';
  dialog.setAttribute('aria-label', name + ' preview screens');
  dialog.innerHTML = '<button type="button" autofocus>Close</button><figure><img alt=""><figcaption aria-live="polite"></figcaption></figure><nav aria-label="Screen navigation"><button type="button">Previous</button> <button type="button">Next</button></nav>';
  const [close, previous, next] = dialog.querySelectorAll('button');
  function show(i: number): void {
    index = i;
    dialog.querySelector('img')!.src = shots[i].src;
    dialog.querySelector('figcaption')!.textContent = shots[i].caption;
    previous.disabled = i === 0;
    next.disabled = i === shots.length - 1;
  }
  close.onclick = () => dialog.close();
  previous.onclick = () => show(index - 1);
  next.onclick = () => show(index + 1);
  dialog.onkeydown = event => {
    if (event.key === 'ArrowLeft' && !previous.disabled) previous.click();
    if (event.key === 'ArrowRight' && !next.disabled) next.click();
  };
  dialog.onclose = () => { dialog.remove(); opener.focus(); };
  section.append(dialog);
  show(index);
  dialog.showModal();
}
