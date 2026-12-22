// kittechsix Landing Page — Router shell
//
// Public collection routes share navigation and footer. Legacy app tours remain available.

import { router } from './utils/router.js';
import { startUsageCounting } from './utils/usage.js';
import { renderHome, leaveHome } from './components/home.js';
import { renderNav } from './components/nav.js';
import { renderCircle } from './components/circle.js';
import { renderCircleRequestForm } from './components/circle-request-form.js';
import { renderCircleConfirm } from './components/circle-confirm.js';
import { renderCircleDecide } from './components/circle-decide.js';
import { renderCircleSignIn } from './components/circle-sign-in.js';
import { renderCircleModerate } from './components/circle-moderate.js';
import { renderCircleNewThread, renderCircleChallenge } from './components/circle-forum-pages.js';
import { renderCircleBoard } from './components/circle-shell-list.js';
import { renderCircleThread } from './components/circle-shell-thread.js';
import { renderCircleYou } from './components/circle-shell-you.js';
import { renderCircleRequests } from './components/circle-shell-requests.js';
import { leaveCircleShell } from './components/circle-shell.js';
import { renderFooter } from './components/footer.js';
import { renderHub, renderDirectory, renderProject, renderLearning, renderProcess, renderProfile } from './components/hub.js';
import { renderWorkDetail } from './components/work-detail.js';
import { renderLegalPage } from './components/legal-page.js';
import { setupScrollAnimations } from './utils/intersection.js';
import { mountFrameSheen } from './components/frame.js';
import { syncDock } from './components/dock.js';
import { renderAgentsPage, leaveAgentsPage } from './components/agents-page.js';

function mount(): HTMLElement | null {
  const app = document.getElementById('app');
  if (!app) return null;
  app.innerHTML = '';
  leaveCircleShell(); // the Circle shell turns the site's dock off for itself; every route starts with it back on
  leaveAgentsPage();
  return app;
}

/** Shared navigation and footer for every destination. */
function page(render: (app: HTMLElement) => void): void {
  const app = mount();
  if (!app) return;
  leaveHome();
  renderNav(app);
  render(app);
  renderFooter(app);
  window.scrollTo(0, 0);
  requestAnimationFrame(() => setupScrollAnimations());
  syncDock();
}

router.on('/', () => {
  const app = mount();
  if (!app) return;
  document.body.style.overflow = '';
  renderHome(app);
  window.scrollTo(0, 0);
  syncDock();
});
router.on('/collection', () => page(renderHub));
router.on('/projects', () => page(renderDirectory));
router.on('/projects/category/:category', p => page(app => renderDirectory(app, p['category'])));
router.on('/projects/search/:query', p => page(app => renderDirectory(app, 'All projects', p['query'])));
router.on('/projects/:id', p => page(app => renderProject(app, p['id'])));
router.on('/learn', () => page(renderLearning));
router.on('/how-i-build', () => page(renderProcess));
router.on('/about', () => page(renderProfile));
router.on('/circle', () => page(renderCircle));
router.on('/circle/request', () => page(renderCircleRequestForm));
router.on('/circle/confirm/:token', p => page(app => renderCircleConfirm(app, p['token'] ?? '')));
router.on('/circle/decide/:action/:token', p => page(app => renderCircleDecide(app, p['action'] ?? '', p['token'] ?? '')));
router.on('/circle/sign-in', () => page(renderCircleSignIn));
router.on('/circle/moderate', () => page(renderCircleModerate));
router.on('/circle/you', () => page(renderCircleYou));
router.on('/circle/requests', () => page(renderCircleRequests));
router.on('/circle/b/:board', p => page(app => renderCircleBoard(app, p['board'] ?? '')));
router.on('/circle/t/:id', p => page(app => renderCircleThread(app, p['id'] ?? '')));
router.on('/circle/new', () => page(app => renderCircleNewThread(app)));
router.on('/circle/new/:board', p => page(app => renderCircleNewThread(app, p['board'])));
router.on('/circle/challenge', () => page(renderCircleChallenge));
router.on('/work', () => page(renderDirectory));
router.on('/work/:id', (params) => page((app) => renderWorkDetail(app, params['id'] ?? '')));
router.on('/legal', () => page(renderLegalPage));
router.on('/agents', () => page(renderAgentsPage));

// Unknown hash → the work index, with the address corrected so the URL never lies
// about what is on screen. Guarded against a redirect loop.
router.onNotFound(() => {
  if (router.currentPath() === '/work') {
    page(renderDirectory);
    return;
  }
  router.navigate('/work');
});

// Skip control lives in index.html as a <button>, not an anchor: a bare "#app" href would be
// parsed by this hash router as the route '/app' and fall through to onNotFound.
document.querySelector<HTMLButtonElement>('[data-skip-main]')?.addEventListener('click', () => {
  const app = document.getElementById('app');
  if (!app) return;
  app.setAttribute('tabindex', '-1');
  app.focus();
});

mountFrameSheen();

router.start();
startUsageCounting();

// Register service worker; auto-reload when a new SW takes over so deploys land instantly.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {
    // SW registration failed — page works fine without it
  });
  // Reload only when a new worker REPLACES an old one (a deploy). A first visit
  // also fires controllerchange when the first worker claims the page; reloading
  // then restarted the home page's logo animation for every new visitor.
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });
}
