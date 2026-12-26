document.documentElement.classList.add('js');

/* Header: solid background after scrolling */
const header = document.querySelector('.site-header');
const updateHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 40);
updateHeader();
window.addEventListener('scroll', updateHeader, { passive: true });

/* Mobile menu */
const menuToggle = document.querySelector('.menu-toggle');
const navigation = document.querySelector('.primary-nav');
const closeMenu = () => {
  menuToggle.setAttribute('aria-expanded', 'false');
  navigation.classList.remove('is-open');
};

menuToggle.addEventListener('click', () => {
  const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
  menuToggle.setAttribute('aria-expanded', String(!isOpen));
  navigation.classList.toggle('is-open', !isOpen);
  if (!isOpen) header.classList.add('is-scrolled');
  else updateHeader();
});
navigation.addEventListener('click', (event) => {
  if (event.target.closest('a')) closeMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeMenu();
});

/* Highlight the nav link for the section in view */
const navLinks = [...navigation.querySelectorAll('a[href^="#"]')];
const sections = navLinks.map((link) => document.querySelector(link.getAttribute('href'))).filter(Boolean);
if ('IntersectionObserver' in window) {
  const sectionObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      navLinks.forEach((link) => link.classList.toggle('is-active', link.getAttribute('href') === `#${entry.target.id}`));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach((section) => sectionObserver.observe(section));

  /* Fade sections in as they appear */
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal').forEach((el) => revealObserver.observe(el));
} else {
  document.querySelectorAll('.reveal').forEach((el) => el.classList.add('is-visible'));
}

/* Directions: open the Google Maps app on Android Chrome */
const directionsLink = document.querySelector('#directions-link');
const isAndroidChrome = /Android/i.test(navigator.userAgent) && /Chrome\/\d+/i.test(navigator.userAgent);
if (directionsLink && isAndroidChrome) {
  const mapsUrl = new URL(directionsLink.href);
  const fallbackUrl = encodeURIComponent(mapsUrl.href);
  directionsLink.href = `intent://${mapsUrl.host}${mapsUrl.pathname}${mapsUrl.search}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${fallbackUrl};end`;
}

/* Photos and videos added through the upload page (listed in media.json) */
const galleryGrid = document.querySelector('.gallery-grid');
const videoGrid = document.querySelector('.video-grid');

const makePhotoItem = (photo) => {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'gallery-item';
  item.dataset.full = photo.src;
  item.dataset.caption = photo.caption || '';
  const image = document.createElement('img');
  image.src = photo.src;
  image.alt = photo.caption || 'ఆలయ ఫోటో';
  image.loading = 'lazy';
  item.append(image);
  if (photo.caption) {
    const caption = document.createElement('span');
    caption.className = 'gallery-caption';
    caption.textContent = photo.caption;
    item.append(caption);
  }
  return item;
};

const makeVideoCard = (clip) => {
  const card = document.createElement('li');
  card.className = 'video-card';
  if (clip.width > clip.height) card.classList.add('is-wide');
  const frame = document.createElement('div');
  frame.className = 'video-frame';
  if (clip.width && clip.height) frame.style.aspectRatio = `${clip.width} / ${clip.height}`;
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = clip.poster ? 'none' : 'metadata';
  if (clip.poster) video.poster = clip.poster;
  video.src = clip.src;
  frame.append(video);
  card.append(frame);
  if (clip.caption) {
    const caption = document.createElement('p');
    caption.textContent = clip.caption;
    card.append(caption);
  }
  return card;
};

if (galleryGrid || videoGrid) {
  fetch('media.json', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    .then((media) => {
      if (!media) return;
      if (galleryGrid) (media.photos || []).forEach((photo) => galleryGrid.append(makePhotoItem(photo)));
      if (videoGrid) (media.videos || []).forEach((clip) => videoGrid.append(makeVideoCard(clip)));
    })
    .catch(() => {});
}

/* Gallery lightbox with previous / next */
const lightbox = document.querySelector('.lightbox');
if (lightbox) {
  const lightboxImage = lightbox.querySelector('img');
  const lightboxCaption = lightbox.querySelector('figcaption');
  let galleryItems = [];
  let current = 0;

  const showImage = (index) => {
    current = (index + galleryItems.length) % galleryItems.length;
    const item = galleryItems[current];
    lightboxImage.src = item.dataset.full;
    lightboxImage.alt = item.querySelector('img').alt;
    lightboxCaption.textContent = [item.dataset.caption, `${current + 1} / ${galleryItems.length}`].filter(Boolean).join('  ·  ');
  };

  // Delegated, so photos added from media.json open too
  document.addEventListener('click', (event) => {
    const item = event.target.closest('.gallery-item');
    if (!item) return;
    galleryItems = [...document.querySelectorAll('.gallery-item')];
    showImage(galleryItems.indexOf(item));
    lightbox.showModal();
  });
  lightbox.querySelector('.lightbox-close').addEventListener('click', () => lightbox.close());
  lightbox.querySelector('.prev').addEventListener('click', () => showImage(current - 1));
  lightbox.querySelector('.next').addEventListener('click', () => showImage(current + 1));
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) lightbox.close();
  });
  lightbox.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') showImage(current - 1);
    if (event.key === 'ArrowRight') showImage(current + 1);
  });

  let touchStartX = 0;
  lightbox.addEventListener('touchstart', (event) => { touchStartX = event.touches[0].clientX; }, { passive: true });
  lightbox.addEventListener('touchend', (event) => {
    const delta = event.changedTouches[0].clientX - touchStartX;
    if (Math.abs(delta) > 50) showImage(current + (delta < 0 ? 1 : -1));
  });
}

document.querySelector('#year').textContent = new Date().getFullYear();
