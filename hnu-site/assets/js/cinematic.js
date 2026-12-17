/* cinematic.js — Premium GSAP Scroll & Hover Animations
   HNU Students For Egypt | Respects prefers-reduced-motion */

(function() {
  'use strict';

  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || typeof gsap === 'undefined') return;

  document.documentElement.classList.add('gsap-ready');
  gsap.registerPlugin(ScrollTrigger);

  function qs(sel, ctx) { return Array.from((ctx || document).querySelectorAll(sel)); }

  let heroAnimatedOnce = false;

  /* ---- Hero Entrance (runs when #home enters DOM) ---- */
  function animateHero() {
    const heroTx = qs('.hero-tx > *');
    const heroLogo = document.querySelector('.hero-logo');
    if (!heroTx.length && !heroLogo) return;

    if (heroTx.length) {
      gsap.killTweensOf(heroTx);
      gsap.fromTo(
        heroTx,
        { opacity: 0, y: 26, filter: 'blur(6px)' },
        {
          opacity: 1, y: 0, filter: 'blur(0px)',
          duration: 0.85,
          ease: 'power3.out',
          stagger: 0.11,
          delay: heroAnimatedOnce ? 0.02 : 0.08
        }
      );
    }

    if (heroLogo) {
      gsap.killTweensOf(heroLogo);
      gsap.fromTo(
        heroLogo,
        { opacity: 0, scale: 0.9, y: 18 },
        {
          opacity: 1, scale: 1, y: 0,
          duration: 1.0,
          ease: 'back.out(1.35)',
          delay: heroAnimatedOnce ? 0.05 : 0.15,
          onComplete: () => {
            gsap.to(heroLogo, {
              y: -10,
              duration: 3.5,
              ease: 'sine.inOut',
              yoyo: true,
              repeat: -1
            });
          }
        }
      );
    }

    heroAnimatedOnce = true;
  }

  /* ---- Scroll Reveal for .rv elements ---- */
  function initScrollReveal() {
    const rvEls = qs('.rv:not(.in)');
    rvEls.forEach(el => {
      gsap.set(el, { opacity: 0, y: 24 });
      ScrollTrigger.create({
        trigger: el,
        start: 'top 88%',
        once: true,
        onEnter: () => {
          const rawDelay = getComputedStyle(el).getPropertyValue('--d').trim() || '0';
          const delay = rawDelay.endsWith('ms') ? parseFloat(rawDelay) / 1000 : (parseFloat(rawDelay) || 0);
          gsap.to(el, {
            opacity: 1,
            y: 0,
            duration: 0.65,
            ease: 'power2.out',
            delay
          });
          el.classList.add('in');
        }
      });
    });
  }

  /* ---- Counter Animation ---- */
  function initCounters() {
    qs('[data-n]').forEach(el => {
      if (el.dataset.counted === '1') return;
      const target = parseInt(el.dataset.n, 10) || 0;
      const plus = el.dataset.p || '';

      ScrollTrigger.create({
        trigger: el,
        start: 'top 88%',
        once: true,
        onEnter: () => {
          el.dataset.counted = '1';
          const counterObj = { val: 0 };
          gsap.to(counterObj, {
            val: target,
            duration: 1.8,
            ease: 'power2.out',
            onUpdate: () => {
              el.textContent = Math.round(counterObj.val) + plus;
            }
          });
        }
      });
    });
  }

  /* ---- Section Heading Underline Animation ---- */
  function initHeadingReveal() {
    qs('main h2').forEach(h2 => {
      gsap.set(h2, { '--underline-w': '0px' });
      ScrollTrigger.create({
        trigger: h2,
        start: 'top 88%',
        once: true,
        onEnter: () => {
          gsap.to(h2, {
            '--underline-w': '64px',
            duration: 0.7,
            ease: 'power2.out',
            delay: 0.2
          });
        }
      });
    });
  }

  /* ---- Committee Cards 3D Tilt on Hover (idempotent binding) ---- */
  function initCardTilt() {
    qs('.ccard').forEach(card => {
      if (card.dataset.tiltBound === '1') return;
      card.dataset.tiltBound = '1';

      card.addEventListener('mousemove', e => {
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const rotX = ((y - rect.height / 2) / (rect.height / 2)) * -7;
        const rotY = ((x - rect.width / 2) / (rect.width / 2)) * 7;

        gsap.to(card, {
          rotationX: rotX,
          rotationY: rotY,
          transformPerspective: 800,
          duration: 0.35,
          ease: 'power2.out'
        });
      });

      card.addEventListener('mouseleave', () => {
        gsap.to(card, {
          rotationX: 0,
          rotationY: 0,
          duration: 0.5,
          ease: 'back.out(1.5)'
        });
      });
    });
  }

  /* ---- Gallery Items Stagger Pop-In ---- */
  function initGalleryAnim() {
    const items = qs('.gal .gi');
    const galContainer = document.querySelector('.gal');
    if (!items.length || !galContainer) return;

    const showItems = () => {
      gsap.to(items, {
        opacity: 1,
        scale: 1,
        y: 0,
        duration: 0.5,
        ease: 'back.out(1.25)',
        stagger: 0.06,
        overwrite: 'auto'
      });
    };

    const rect = galContainer.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.92) {
      gsap.set(items, { opacity: 1, scale: 1, y: 0 });
      return;
    }

    gsap.set(items, { opacity: 0, scale: 0.9, y: 18 });

    ScrollTrigger.create({
      trigger: galContainer,
      start: 'top 88%',
      once: true,
      onEnter: showItems,
      onEnterBack: showItems
    });
  }

  /* ---- Event Cards Slide-In ---- */
  function initEventAnim() {
    qs('.ev.card, .ev.rv').forEach((ev, i) => {
      gsap.set(ev, { opacity: 0, x: i % 2 === 0 ? -26 : 26 });
      ScrollTrigger.create({
        trigger: ev,
        start: 'top 88%',
        once: true,
        onEnter: () => {
          gsap.to(ev, {
            opacity: 1,
            x: 0,
            duration: 0.6,
            ease: 'power2.out'
          });
        }
      });
    });
  }

  /* ---- Persistent Scroll-Shrink Nav ---- */
  function initNavScroll() {
    const nav = document.querySelector('.nav');
    if (!nav) return;

    const syncScrolled = () => {
      nav.classList.toggle('scrolled', window.scrollY > 40);
    };
    syncScrolled();

    ScrollTrigger.create({
      start: 40,
      onEnter: () => nav.classList.add('scrolled'),
      onLeaveBack: () => nav.classList.remove('scrolled')
    });
  }

  /* ---- Parallax on stat counters ---- */
  function initCounterParallax() {
    const counters = document.querySelector('.counters');
    if (!counters) return;

    gsap.to(counters, {
      y: -16,
      ease: 'none',
      scrollTrigger: {
        trigger: counters,
        start: 'top bottom',
        end: 'bottom top',
        scrub: 1.5
      }
    });
  }

  /* ---- Setup all active route animations ---- */
  function setupAnimations(withHero) {
    ScrollTrigger.getAll().forEach(t => t.kill());

    if (withHero && document.querySelector('.hero-tx')) {
      animateHero();
    }
    initNavScroll();
    initScrollReveal();
    initHeadingReveal();
    initCounters();
    initCardTilt();
    initGalleryAnim();
    initEventAnim();
    initCounterParallax();

    ScrollTrigger.refresh();
  }

  function init() {
    setupAnimations(true);
    setTimeout(() => ScrollTrigger.refresh(), 450);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* ---- Re-init cleanly on SPA navigation ---- */
  const appEl = document.getElementById('app');
  if (appEl) {
    let mutTimer = null;
    let lastHadHero = !!document.querySelector('#home');
    const observer = new MutationObserver(() => {
      clearTimeout(mutTimer);
      mutTimer = setTimeout(() => {
        const hasHeroNow = !!document.querySelector('#home');
        const enteredHome = hasHeroNow && !lastHadHero;
        lastHadHero = hasHeroNow;
        setupAnimations(enteredHome);
      }, 100);
    });
    observer.observe(appEl, { childList: true });
  }

  window.cinematicRefresh = () => setupAnimations(false);
})();
