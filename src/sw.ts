// Service Worker — kittechsix Landing Page

// Bump this whenever the shell or navigation changes so returning visitors
// receive the current site instead of a stale service-worker cache.
const CACHE_NAME = 'kittechsix-v110-escharotomy-1420';

const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/assets/andy-kitlowski-profile-20260909.jpg',
  '/assets/andy-kitlowski-physician-crop.jpg',
  '/styles/fonts.css',
  '/styles/tokens.css',
  '/styles/global.css',
  '/styles/nav.css',
  '/styles/hero.css',
  '/styles/home.css',
  '/styles/case-illustration.css',
  '/styles/case-player.css',
  '/cases/case-data.js',
  '/cases/case-player.js',
  '/cases/illustration.js',
  '/cases/lateralization-controller.js',
  '/cases/lateralization-model.js',
  '/cases/vertigo-case.js',

  '/components/home.js',
  '/components/home-sections.js',
  '/assets/shift-intro.webp',
  '/assets/cases/house-fire/fluidhome.webp',
  '/assets/cases/house-fire/tbsasearch.webp',
  '/assets/cases/house-fire/tbsamap.webp',
  '/assets/cases/house-fire/tbsaface.webp',
  '/assets/cases/house-fire/tbsachest.webp',
  '/assets/cases/house-fire/tbsafront.webp',
  '/assets/cases/house-fire/tbsarear.webp',
  '/assets/cases/house-fire/tbsatotal.webp',
  '/assets/cases/house-fire/burnhome.webp',
  '/assets/cases/house-fire/burnsearch.webp',
  '/assets/cases/house-fire/burnstart.webp',
  '/assets/cases/house-fire/burnoutline.webp',
  '/assets/cases/house-fire/burnfind.webp',
  '/assets/cases/house-fire/parkcard.webp',
  '/assets/cases/house-fire/parkcarry.webp',
  '/assets/cases/house-fire/parkweight.webp',
  '/assets/cases/house-fire/parktime.webp',
  '/assets/cases/house-fire/parkrate.webp',
  '/assets/cases/house-fire/eschome.webp',
  '/assets/cases/house-fire/escsearch.webp',
  '/assets/cases/house-fire/escburn.webp',
  '/assets/cases/house-fire/esctool.webp',
  '/assets/cases/house-fire/escnav.webp',
  '/assets/cases/house-fire/escind.webp',
  '/assets/cases/house-fire/escsigns.webp',
  '/assets/cases/house-fire/escsetup.webp',
  '/assets/cases/house-fire/esctech.webp',
  '/assets/cases/house-fire/closing.webp',
  '/assets/cases/house-fire/airway.webp',
  '/assets/cases/house-fire/consult.webp',
  '/assets/cases/house-fire/details.webp',
  '/assets/cases/house-fire/home.webp',
  '/assets/cases/house-fire/cnassessment.webp',
  '/assets/cases/house-fire/cndiagnosis.webp',
  '/assets/cases/house-fire/cndose.webp',
  '/assets/cases/house-fire/rxdetails.webp',
  '/assets/cases/house-fire/cnfull.webp',
  '/assets/cases/house-fire/cnopen.webp',
  '/assets/cases/house-fire/cnsearch.webp',
  '/assets/cases/house-fire/cnsuspect.webp',
  '/assets/cases/house-fire/kale.webp',
  '/assets/cases/house-fire/scroll.webp',
  '/assets/cases/house-fire/search.webp',
  '/assets/cases/house-fire/tools.webp',

  '/assets/review-team.webp',
  '/assets/screens/mymedkitt-burn-tbsa.jpg',
  '/assets/screens/vertigo-hints-demo-v4.png',
  '/components/vertigo-showcase.js',
  '/components/app-picker.js',
  '/utils/usage.js',
  '/utils/telemetry.js',
  '/data/studio-catalog.js',
  '/components/consult-phone.js',
  '/components/contact-sheet.js',
  '/components/consult-preview-search.js',
  '/styles/circle.css',
  '/assets/consult-preview/allow-list.js',
  '/assets/consult-preview/assets/medkitt-header-logo.png',
  '/assets/consult-preview/components/answer-lines.js',
  '/assets/consult-preview/components/button-3d.js',
  '/assets/consult-preview/components/card-nav.js',
  '/assets/consult-preview/components/card-typeset.js',
  '/assets/consult-preview/components/consult-flow.js',
  '/assets/consult-preview/components/contextual-toolbar.js',
  '/assets/consult-preview/components/critical-actions.js',
  '/assets/consult-preview/components/cut-scale.js',
  '/assets/consult-preview/components/dashboard.js',
  '/assets/consult-preview/components/decision-card.js',
  '/assets/consult-preview/components/detail-chapters.js',
  '/assets/consult-preview/components/drug-store.js',
  '/assets/consult-preview/components/info-page.js',
  '/assets/consult-preview/components/mse-summary-modal.js',
  '/assets/consult-preview/components/pathway-outline.js',
  '/assets/consult-preview/components/pipe-tables.js',
  '/assets/consult-preview/components/rapid-card.js',
  '/assets/consult-preview/components/reference-table.js',
  '/assets/consult-preview/components/search-kind.js',
  '/assets/consult-preview/components/search-landing-ui.js',
  '/assets/consult-preview/components/step-rail.js',
  '/assets/consult-preview/components/text-renderer.js',
  '/assets/consult-preview/components/toast.js',
  '/assets/consult-preview/components/tool-icons.js',
  '/assets/consult-preview/data/categories.js',
  '/assets/consult-preview/data/dose-calc-optout.js',
  '/assets/consult-preview/data/drug-store.js',
  '/assets/consult-preview/data/feature-flags.js',
  '/assets/consult-preview/data/trees/svt.js',
  '/assets/consult-preview/fonts/EBGaramond-400.woff2',
  '/assets/consult-preview/fonts/EBGaramond-400i.woff2',
  '/assets/consult-preview/fonts/HankenGrotesk.woff2',
  '/assets/consult-preview/fonts/IBMPlexMono-400.woff2',
  '/assets/consult-preview/fonts/IBMPlexMono-500.woff2',
  '/assets/consult-preview/fonts/PlayfairDisplay.woff2',
  '/assets/consult-preview/host.js',
  '/assets/consult-preview/index.html',
  '/assets/consult-preview/phone.css',
  '/assets/consult-preview/services/cache-db.js',
  '/assets/consult-preview/services/category-service.js',
  '/assets/consult-preview/services/consult-flow-controller.js',
  '/assets/consult-preview/services/consult-history.js',
  '/assets/consult-preview/services/consult-usage.js',
  '/assets/consult-preview/services/forward-steps.js',
  '/assets/consult-preview/services/kittmd-analytics.js',
  '/assets/consult-preview/services/open-consults.js',
  '/assets/consult-preview/services/pins.js',
  '/assets/consult-preview/services/rapid-service.js',
  '/assets/consult-preview/services/result-plate.js',
  '/assets/consult-preview/services/router.js',
  '/assets/consult-preview/services/search-asked.js',
  '/assets/consult-preview/services/search-landing.js',
  '/assets/consult-preview/services/section-rail.js',
  '/assets/consult-preview/services/storage.js',
  '/assets/consult-preview/services/supabase.js',
  '/assets/consult-preview/services/swipe-gesture.js',
  '/assets/consult-preview/services/tree-engine.js',
  '/assets/consult-preview/services/tree-service.js',
  '/assets/consult-preview/style.css',
  '/assets/screens/vertigo-v4-lateralize.png',
  '/assets/screens/vertigo-v4-body-map.png',
  '/assets/screens/vertigo-v4-exam-walk.png',
  '/assets/kittech-logo.webp',
  '/assets/kittech-logo-sm.webp',
  '/styles/work.css',
  '/styles/page.css',
  '/styles/frame.css',
  '/styles/hub.css',
  '/styles/dock.css',
  '/components/dock.js',
  '/components/hub.js',
  '/components/circle.js',
  '/components/circle-forum-ui.js',
  '/components/circle-forum-form.js',
  '/components/circle-forum-pages.js',
  '/components/circle-shell.js',
  '/components/circle-shell-list.js',
  '/components/circle-shell-thread.js',
  '/components/circle-shell-requests.js',
  '/components/circle-shell-you.js',
  '/components/circle-forum-mod.js',
  '/components/circle-forum-svt.js',
  '/utils/circle-forum.js',
  '/utils/circle-shell-logic.js',
  '/utils/circle-arrival.js',
  '/utils/identifier-screen.js',
  '/utils/circle-copy.js',
  '/data/svt-step.js',
  '/styles/featured.css',
  '/styles/showcase.css',
  '/styles/demo.css',
  '/styles/quality-team.css',
  '/styles/about.css',
  '/styles/footer.css',
  '/styles/contact-modal.css',
  '/styles/app-tabs.css',
  '/styles/privacy.css',
  '/styles/legal.css',
  '/main.js',
  '/components/quality-team.js',
  '/components/frame.js',
  '/components/work-detail.js',
  '/components/legal-page.js',
  '/components/about.js',
  '/components/app-tabs.js',
  '/components/privacy.js',
  '/components/disclaimer.js',
  '/components/legal.js',
  '/components/email-signup.js',
  '/components/footer.js',
  '/components/contact-modal.js',
  '/components/nav.js',
  '/components/product-showcase.js',
  '/data/app-registry.js',
  '/data/release.js',
  '/data/previews.js',
  '/data/consult-list.js',
  '/data/medicine-changes.js',
  '/components/medicine-changes.js',
  '/utils/intersection.js',
  '/utils/router.js',
  '/utils/storage.js',
  '/utils/supabase.js',
  '/assets/fonts/hanken.woff2',
  '/assets/fonts/inter.woff2',
  '/assets/fonts/fraunces-italic.woff2',
  '/assets/fonts/geist.woff2',
  '/assets/fonts/geist-mono.woff2',
  '/assets/fonts/instrument-sans.woff2',
  '/assets/fonts/instrument-serif.woff2',
  '/assets/fonts/instrument-serif-italic.woff2',
  '/assets/fonts/EBGaramond-400.woff2',
  '/assets/fonts/EBGaramond-400i.woff2',
  '/assets/fonts/PlayfairDisplay.woff2',
  '/assets/fonts/IBMPlexMono-400.woff2',
  '/assets/fonts/IBMPlexMono-500.woff2',
  '/assets/icons/kittech-brain.png',
  '/assets/icons/mymedkitt-current.png',
  '/assets/icons/mystroke-kitt.png',
  '/assets/icons/acidbase.png',
  '/assets/icons/electrokitt.png',
  '/assets/icons/endocrinekitt.png',
  '/assets/icons/echokitt.png',
  '/assets/icons/myvertigoapp.png',
  '/assets/kittechsix-logo.webp',
  '/assets/previews/mymedkitt/01-home-specialties.jpg',
  '/assets/previews/mymedkitt/02-search-results.jpg',
  '/assets/previews/mymedkitt/03-differential-choices.jpg',
  '/assets/previews/mymedkitt/04-tree-ecg-first.jpg',
  '/assets/previews/mymedkitt/05-tree-heart-pathway.jpg',
  '/assets/previews/mymedkitt/06-calculator-result.jpg',
  '/assets/previews/mymedkitt/07-drug-card.jpg',
  '/assets/previews/myvertigoapp/01-launcher.jpg',
  '/assets/previews/myvertigoapp/02-epley-maneuver-drawing.jpg',
  '/assets/previews/myvertigoapp/03-inner-ear-3d.jpg',
  '/assets/previews/myvertigoapp/04-hints-nystagmus-step.jpg',
  '/assets/previews/myvertigoapp/05-lateralize-sick-ear.jpg',
  '/assets/previews/myvertigoapp/06-ask-the-workup.jpg',
  '/assets/previews/myvertigoapp/07-vertigo-map.jpg',
];

// Use 'any' to work around ServiceWorkerGlobalScope typing
const sw = self as any;

sw.addEventListener('install', (event: any) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache: Cache) => cache.addAll(ASSETS_TO_CACHE))
  );
  sw.skipWaiting();
});

sw.addEventListener('activate', (event: any) => {
  event.waitUntil(
    caches.keys().then((names: string[]) =>
      Promise.all(
        names
          .filter(name => name !== CACHE_NAME)
          .map(name => caches.delete(name))
      )
    )
  );
  sw.clients.claim();
});

sw.addEventListener('fetch', (event: any) => {
  const url = new URL(event.request.url);

  // Never intercept or cache cross-origin (Supabase API, analytics) or non-GET
  // requests. Cache Storage is for this site's own shell and assets only.
  if (url.origin !== sw.location.origin || event.request.method !== 'GET') return;

  // API calls are never cached or intercepted.
  if (url.pathname.startsWith('/api/')) return;

  // Images: cache-first
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(event.request).then((cached: Response | undefined) =>
        cached || fetch(event.request).then((response: Response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache: Cache) => cache.put(event.request, clone));
          return response;
        })
      )
    );
    return;
  }

  // Everything else: network-first
  event.respondWith(
    fetch(event.request)
      .then((response: Response) => {
        const clone = response.clone();
        caches.open(CACHE_NAME).then((cache: Cache) => cache.put(event.request, clone));
        return response;
      })
      .catch(() => caches.match(event.request) as Promise<Response>)
  );
});
