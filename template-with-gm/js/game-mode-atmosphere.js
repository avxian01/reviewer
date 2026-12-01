/* Game Mode atmospheric environment: lightweight, automatic and responsive. */
(() => {
  'use strict';
  const home = () => document.getElementById('home-screen');
  const isGameHome = () => {
    const screen = home();
    return !!(screen && screen.classList.contains('active') && screen.classList.contains('game-mode-active'));
  };
  let scene, active = false, weatherTimer = null, eventTimer = null;
  const weather = ['clear', 'cloudy', 'rain', 'windy', 'storm', 'mystic'];

  function ensureScene() {
    if (scene && scene.isConnected) return scene;
    scene = document.createElement('div');
    scene.className = 'game-atmosphere';
    scene.setAttribute('aria-hidden', 'true');
    scene.innerHTML = `
      <div class="atmo-sky"></div>
      <div class="atmo-stars"></div>
      <div class="atmo-aurora"></div>
      <div class="atmo-cloud atmo-cloud-back"></div>
      <div class="atmo-cloud atmo-cloud-front"></div>
      <div class="atmo-citadel">
        <svg viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice" role="presentation">
          <defs>
            <linearGradient id="citadelStone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#53627d"/><stop offset="1" stop-color="#101a2d"/></linearGradient>
            <linearGradient id="citadelGlow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1ca7b" stop-opacity=".9"/><stop offset="1" stop-color="#b87942" stop-opacity=".2"/></linearGradient>
          </defs>
          <path d="M0 330 L95 300 155 315 220 278 286 305 350 266 420 296 500 260 565 286 635 248 710 280 780 246 850 282 930 250 1000 287 1080 260 1150 292 1220 258 1300 290 1370 270 1440 300 V420 H0Z" fill="#101a2c" opacity=".72"/>
          <g fill="url(#citadelStone)" stroke="#8d9ab0" stroke-opacity=".16" stroke-width="2">
            <path d="M180 390V220h75v-42l38-45 38 45v42h65v170Z"/>
            <path d="M260 390V150h88v-46l35-52 35 52v46h70v240Z"/>
            <path d="M430 390V210h95v-36l42-48 42 48v36h78v180Z"/>
            <path d="M580 390V125h112v-45l44-60 44 60v45h92v265Z"/>
            <path d="M800 390V205h92v-40l39-48 39 48v40h75v185Z"/>
            <path d="M1000 390V160h100v-43l39-54 39 54v43h82v230Z"/>
            <path d="M1190 390V228h70v-38l35-43 35 43v38h60v162Z"/>
          </g>
          <g fill="#0b1425">
            <path d="M298 390v-72q0-34 25-34t25 34v72M620 390v-92q0-42 28-42t28 42v92M1048 390v-75q0-36 27-36t27 36v75"/>
            <path d="M465 390v-55q0-26 20-26t20 26v55M845 390v-55q0-26 20-26t20 26v55M1240 390v-48q0-22 17-22t17 22v48"/>
          </g>
          <g fill="url(#citadelGlow)" opacity=".8">
            <rect x="285" y="206" width="9" height="22" rx="4"/><rect x="377" y="205" width="9" height="22" rx="4"/>
            <rect x="615" y="177" width="10" height="24" rx="4"/><rect x="690" y="177" width="10" height="24" rx="4"/>
            <rect x="1030" y="207" width="10" height="24" rx="4"/><rect x="1110" y="207" width="10" height="24" rx="4"/>
          </g>
          <path d="M0 390 Q260 350 480 390 T960 386 T1440 380 V420 H0Z" fill="#080f1d"/>
        </svg>
      </div>
      <div class="atmo-mist"></div>
      <div class="atmo-rain"></div>
      <div class="atmo-wind"></div>
      <div class="atmo-particles"></div>
      <div class="atmo-lightning"></div>`;
    document.body.prepend(scene);
    return scene;
  }

  function setWeather(next) {
    const el = ensureScene();
    weather.forEach(name => el.classList.remove(`weather-${name}`));
    el.classList.add(`weather-${next}`);
    el.dataset.weather = next;
  }

  function lightning() {
    if (!active || !scene || !['storm', 'cloudy', 'rain'].includes(scene.dataset.weather)) return;
    scene.classList.remove('lightning-strike');
    void scene.offsetWidth;
    scene.classList.add('lightning-strike');
    window.setTimeout(() => scene && scene.classList.remove('lightning-strike'), 650);
  }

  function scheduleWeather() {
    if (weatherTimer) clearTimeout(weatherTimer);
    if (!active) return;
    const current = scene.dataset.weather || 'clear';
    let next = weather[Math.floor(Math.random() * weather.length)];
    if (next === current) next = weather[(weather.indexOf(current) + 1 + Math.floor(Math.random() * 4)) % weather.length];
    setWeather(next);
    // Rare atmospheric event independent of the current weather.
    if (Math.random() < .34) window.setTimeout(() => {
      if (!active) return;
      scene.classList.add('wind-gust');
      window.setTimeout(() => scene && scene.classList.remove('wind-gust'), 5200);
    }, 9000 + Math.random() * 12000);
    weatherTimer = window.setTimeout(scheduleWeather, 65000 + Math.random() * 55000);
  }

  function scheduleEvents() {
    if (eventTimer) clearTimeout(eventTimer);
    if (!active) return;
    eventTimer = window.setTimeout(() => {
      if (!active) return;
      if (Math.random() < .58) lightning();
      else {
        scene.classList.add('celestial-pulse');
        window.setTimeout(() => scene && scene.classList.remove('celestial-pulse'), 5000);
      }
      scheduleEvents();
    }, 18000 + Math.random() * 32000);
  }

  function activate() {
    if (active) return;
    active = true;
    ensureScene();
    document.body.classList.add('game-atmosphere-active');
    if (!scene.dataset.weather) setWeather('clear');
    scheduleWeather();
    scheduleEvents();
  }

  function deactivate() {
    if (!active) return;
    active = false;
    document.body.classList.remove('game-atmosphere-active');
    if (weatherTimer) clearTimeout(weatherTimer);
    if (eventTimer) clearTimeout(eventTimer);
    weatherTimer = eventTimer = null;
  }

  function sync() { isGameHome() ? activate() : deactivate(); }
  const observer = new MutationObserver(sync);
  function init() {
    const screen = home();
    if (screen) observer.observe(screen, { attributes: true, attributeFilter: ['class'] });
    observer.observe(document.body, { childList: true, subtree: true });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) deactivate();
    else sync();
  });
})();
