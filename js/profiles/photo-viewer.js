const localPhoto = /^assets\/demo\/photos\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\.(?:webp|jpe?g|png)$/i;

export function localPhotoSource(photo) {
  return localPhoto.test(photo?.src) ? photo.src : undefined;
}

export function createPhotoViewer(dialog) {
  const image = dialog.querySelector('.photo-viewer-image');
  const label = dialog.querySelector('.photo-viewer-label');
  const previous = dialog.querySelector('.photo-viewer-previous');
  const next = dialog.querySelector('.photo-viewer-next');
  const close = dialog.querySelector('.photo-viewer-close');
  const count = dialog.querySelector('.photo-viewer-count');
  let entries = [];
  let current;

  function availablePhotos() {
    return entries.filter(({ failed }) => !failed);
  }

  function show(entry) {
    const photos = availablePhotos();
    const index = photos.indexOf(entry);
    if (index < 0) return;
    current = entry;
    image.alt = entry.alt;
    image.src = entry.src;
    label.textContent = entry.label;
    label.hidden = !entry.label;
    label.classList.toggle('photo-viewer-caption', entry.caption);
    count.hidden = previous.hidden = next.hidden = photos.length < 2;
    count.textContent = `${index + 1} of ${photos.length}`;
  }

  function move(direction) {
    const photos = availablePhotos();
    if (photos.length < 2) return;
    const index = photos.indexOf(current);
    show(photos[(index + direction + photos.length) % photos.length]);
  }

  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    image.removeAttribute('src');
    label.textContent = '';
    label.hidden = true;
    current = undefined;
  });

  return {
    reset() {
      if (dialog.open) dialog.close();
      entries = [];
    },
    thumbnail(photo, className, fallback, { label = fallback, caption = false } = {}) {
      const src = localPhotoSource(photo);
      if (!src) return null;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `household-thumbnail ${className}`;
      const alt = photo.alt?.trim() || fallback;
      const entry = { src, alt, label, caption, failed: false };
      entries.push(entry);
      button.setAttribute('aria-label', `Enlarge photo: ${alt}`);
      const thumb = document.createElement('img');
      thumb.alt = '';
      thumb.loading = 'lazy';
      if (photo.thumbnailPosition === 'top') thumb.style.objectPosition = 'center top';
      thumb.addEventListener('error', () => {
        entry.failed = true;
        button.remove();
        if (!dialog.open) return;
        const replacement = current === entry ? availablePhotos()[0] : current;
        if (replacement) show(replacement);
        else dialog.close();
      }, { once: true });
      thumb.src = entry.src;
      button.append(thumb);
      button.addEventListener('click', () => {
        show(entry);
        dialog.showModal();
      });
      return button;
    },
  };
}
