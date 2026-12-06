// The embedded consult is the pinned myMedKitt preview in assets/consult-preview.
export function mountConsultPhone(app: HTMLElement): void {
  app.querySelectorAll('.kx-pick-chips,.kx-pick-phone,.kx-pick-cap').forEach(node => node.remove());
  const stage = document.createElement('section');
  stage.className = 'consult-phone';
  stage.setAttribute('aria-label', 'Interactive myMedKitt preview');
  stage.innerHTML = '<p class="consult-phone-cue">Tap an answer to try the SVT consult.</p><div class="consult-phone-fit"><iframe title="Interactive myMedKitt SVT consult" loading="lazy" src="assets/consult-preview/index.html"></iframe></div><p class="consult-phone-legal">NOT FDA CLEARED — for licensed clinician use only. Decision support, not a substitute for clinical judgment.</p>';
  app.querySelector('.kx-pick-id')!.after(stage);
  const frame = stage.querySelector('iframe')!;
  const box = stage.querySelector<HTMLElement>('.consult-phone-fit')!;
  const fit = (): void => {
    const available = (window.visualViewport?.height ?? innerHeight) - 124 - stage.querySelector('.consult-phone-cue')!.clientHeight - stage.querySelector('.consult-phone-legal')!.clientHeight;
    const scale = Math.min(1, stage.clientWidth / 390, Math.max(200, available) / 844);
    box.style.width = 390 * scale + 'px';
    box.style.height = 844 * scale + 'px';
    frame.style.transform = 'scale(' + scale + ')';
  };
  const lifecycle = new AbortController();
  const options = { signal: lifecycle.signal };
  const observer = new ResizeObserver(fit);
  observer.observe(stage);
  window.visualViewport?.addEventListener('resize', fit, options);
  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== frame.contentWindow || event.data?.type !== 'kx-phone') return;
    const cue = stage.querySelector('.consult-phone-cue')!;
    if (event.data.event === 'advance') cue.textContent = 'Scroll the card or use Back and Start over.';
    if (event.data.event === 'end') {
      cue.textContent = 'End of consult. Choose Start over to try again.';
      const ask = app.querySelector<HTMLElement>('[data-pick-ask]')!;
      ask.classList.add('kx-pick-open');
      ask.removeAttribute('inert');
      ask.removeAttribute('aria-hidden');
    }
  }, options);
  window.addEventListener('hashchange', () => { observer.disconnect(); lifecycle.abort(); }, { once:true });
  fit();
}
