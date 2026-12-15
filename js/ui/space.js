/* 科技太空风装饰层：全局星空背景 + 首页插画横幅。纯装饰，不影响任何数据。 */
(function () {
  'use strict';
  window.SL = window.SL || {};

  // 固定种子的伪随机数，保证每次打开星星位置一致
  function rng(seed) { let s = seed; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }

  const MOON = `<svg viewBox="0 0 80 80"><defs><linearGradient id="sl-moon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset="1" stop-color="#f3cf7a"/></linearGradient></defs>
    <path d="M52 8a32 32 0 1 0 22 50A28 28 0 0 1 52 8z" fill="url(#sl-moon)"/>
    <circle cx="30" cy="50" r="4" fill="#efc46a" opacity=".55"/><circle cx="40" cy="64" r="2.6" fill="#efc46a" opacity=".5"/><circle cx="22" cy="36" r="2.2" fill="#efc46a" opacity=".45"/></svg>`;

  const ROCKET = `<svg viewBox="0 0 80 160"><defs>
      <linearGradient id="sl-body" x1="0" x2="1"><stop offset="0" stop-color="#e9eef6"/><stop offset=".45" stop-color="#ffffff"/><stop offset="1" stop-color="#aab6c8"/></linearGradient>
      <linearGradient id="sl-flame" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd27a"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></linearGradient>
      <linearGradient id="sl-trail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <path d="M30 104 L50 104 L62 160 L18 160 Z" fill="url(#sl-trail)"/>
    <path class="flame" d="M32 100 Q40 136 48 100 Z" fill="url(#sl-flame)"/>
    <path d="M28 78 L14 98 L28 94 Z" fill="#9fb0c6"/><path d="M52 78 L66 98 L52 94 Z" fill="#9fb0c6"/>
    <path d="M40 4 C56 22 56 70 52 98 L28 98 C24 70 24 22 40 4 Z" fill="url(#sl-body)" stroke="#c7d1df" stroke-width="1"/>
    <circle cx="40" cy="44" r="7" fill="#5ab4dc" stroke="#e8f4fb" stroke-width="2.5"/></svg>`;

  const SATURN = `<svg viewBox="0 0 160 110"><defs><radialGradient id="sl-sat" cx=".35" cy=".35" r=".75"><stop offset="0" stop-color="#e9f7ff"/><stop offset="1" stop-color="#9fd4f0"/></radialGradient></defs>
    <path d="M18 70 C4 84 40 86 80 70" fill="none" stroke="#efc46a" stroke-width="6" stroke-linecap="round"/>
    <circle cx="80" cy="55" r="38" fill="url(#sl-sat)"/>
    <path d="M80 70 C120 54 156 30 142 20 C132 13 110 20 98 26" fill="none" stroke="#efc46a" stroke-width="6" stroke-linecap="round"/></svg>`;

  const SATELLITE = `<svg viewBox="0 0 90 40"><g transform="rotate(-14 45 20)">
    <rect x="2" y="14" width="30" height="12" rx="2" fill="#7fb6de"/><rect x="58" y="14" width="30" height="12" rx="2" fill="#7fb6de"/>
    <line x1="12" y1="14" x2="12" y2="26" stroke="#a9d3ef"/><line x1="22" y1="14" x2="22" y2="26" stroke="#a9d3ef"/><line x1="68" y1="14" x2="68" y2="26" stroke="#a9d3ef"/><line x1="78" y1="14" x2="78" y2="26" stroke="#a9d3ef"/>
    <rect x="34" y="10" width="22" height="20" rx="4" fill="#fff" stroke="#c7d1df"/><circle cx="45" cy="8" r="3" fill="#f3b85a"/></g></svg>`;

  const MINI_ROCKET = `<svg viewBox="0 0 70 30"><path d="M2 16 L18 14 L18 18 Z" fill="#ffd27a" class="flame"/>
    <path d="M16 10 C30 4 52 6 66 15 C52 24 30 26 16 20 Z" fill="#fff" stroke="#c7d1df"/><circle cx="46" cy="15" r="4" fill="#5ab4dc"/>
    <path d="M22 10 L14 3 L30 8 Z M22 20 L14 27 L30 22 Z" fill="#9fb0c6"/></svg>`;

  const GALAXY = `<svg viewBox="0 0 200 70"><defs><radialGradient id="sl-gal"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#e4dcff" stop-opacity=".9"/><stop offset="1" stop-color="#c9bfff" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="100" cy="35" rx="96" ry="26" fill="url(#sl-gal)"/>
    <ellipse cx="100" cy="35" rx="92" ry="22" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.2"/></svg>`;

  function stars(n, seed, cls) {
    const r = rng(seed); let s = '';
    for (let i = 0; i < n; i++) {
      const big = r() < 0.18;
      s += `<i class="${cls}${big ? ' big' : ''}" style="left:${(r() * 100).toFixed(2)}%;top:${(r() * 100).toFixed(2)}%;animation-delay:${(r() * 4).toFixed(2)}s;animation-duration:${(2.5 + r() * 3).toFixed(2)}s"></i>`;
    }
    return s;
  }

  function orbs(seed) {
    const r = rng(seed), colors = ['#d9c8ff', '#bfe6f7', '#ffd9e6', '#f6dcc3'];
    let s = '';
    for (let i = 0; i < 6; i++) {
      const sz = 10 + Math.round(r() * 18);
      s += `<b class="orb" style="left:${(r() * 96).toFixed(1)}%;top:${(r() * 92).toFixed(1)}%;width:${sz}px;height:${sz}px;--c:${colors[i % 4]};animation-delay:${(-r() * 8).toFixed(1)}s"></b>`;
    }
    return s;
  }

  SL.space = {
    // 全局背景：固定在页面最底层
    sky() {
      return `<div class="sky" aria-hidden="true">
        ${stars(70, 7, 'star')}${orbs(3)}
        <div class="shoot s1"></div><div class="shoot s2"></div>
        <div class="sky-planet">${SATURN}</div>
      </div>`;
    },
    // 首页横幅插画
    scene() {
      return `<div class="scene" aria-hidden="true">
        ${stars(34, 11, 'star')}${orbs(21)}
        <div class="sc-moon">${MOON}</div>
        <div class="sc-mini">${MINI_ROCKET}</div>
        <div class="sc-galaxy">${GALAXY}</div>
        <div class="shoot s1"></div>
        <div class="sc-saturn">${SATURN}</div>
        <div class="sc-sat">${SATELLITE}</div>
        <div class="sc-rocket">${ROCKET}</div>
        <svg class="sc-orbit" viewBox="0 0 1000 100" preserveAspectRatio="none"><path d="M0 70 Q500 10 1000 60" fill="none" stroke="#fff" stroke-opacity=".7" stroke-width="2" stroke-dasharray="2 8" stroke-linecap="round"/></svg>
      </div>`;
    },
  };
})();
