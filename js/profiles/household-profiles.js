import { householdIcon } from './household-icon.js';
import { createPhotoViewer } from './photo-viewer.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function memberList(people, dogs, photoThumbnail) {
  const members = [...people, ...dogs];
  if (!members.length) return null;
  const list = element('ul', 'household-members');
  list.setAttribute('role', 'list');
  for (const [index, member] of members.entries()) {
    const item = element('li', 'household-member');
    item.dataset.recordId = member.id;
    if (index === people.length) {
      item.append(element('h3', 'household-sr-only', 'Dogs'), householdIcon('dogs'));
    }
    const portrait = photoThumbnail(member.photo, 'household-portrait', member.firstName ?? member.name);
    if (portrait) item.append(portrait);
    const details = element('div', 'household-details');
    details.append(element('strong', 'household-name', member.firstName ?? member.name));
    for (const [field, label] of [['email', 'Email'], ['phone', 'Phone']]) {
      if (!member[field]) continue;
      // Demo contacts are plain text, with no mailto, tel, or click action.
      const contact = element('span', 'household-contact');
      contact.append(householdIcon(field), element('span', 'household-sr-only', `${label}: `), element('span', 'household-contact-value', member[field]));
      details.append(contact);
    }
    item.append(details);
    list.append(item);
  }
  return list;
}

export function createHouseholdProfiles(L, map, panel) {
  const title = panel.querySelector('#household-address');
  const summary = panel.querySelector('.household-summary');
  const content = panel.querySelector('.household-content');
  const closeButton = panel.querySelector('.household-close');
  const photos = createPhotoViewer(document.querySelector('#household-photo-viewer'));
  const residences = new Map();
  let selected;

  function close({ restoreFocus = true } = {}) {
    if (!selected) return;
    photos.reset();
    const trigger = selected.getElement();
    trigger?.setAttribute('aria-pressed', 'false');
    selected = undefined;
    panel.hidden = true;
    if (restoreFocus) (trigger?.isConnected ? trigger : map.getContainer()).focus({ preventScroll: true });
  }

  function keepHouseVisible() {
    if (!selected) return;
    const view = map.getContainer().getBoundingClientRect();
    const center = map.latLngToContainerPoint(selected.getBounds().getCenter());
    const max = map.getSize();
    panel.classList.remove('household-panel-left');
    let drawer = panel.getBoundingClientRect();
    const desktop = !matchMedia('(max-width: 760px), (orientation: landscape) and (max-height: 500px) and (pointer: coarse)').matches;
    const footprint = selected.getElement().getBoundingClientRect();
    const paddingX = Math.max(18, footprint.width / 2 + 8);
    const paddingY = Math.max(18, footprint.height / 2 + 8);
    if (desktop && map.getZoom() === map.getMinZoom() && center.x > drawer.left - view.left - paddingX) {
      panel.classList.add('household-panel-left');
      drawer = panel.getBoundingClientRect();
    }
    const left = panel.classList.contains('household-panel-left') ? drawer.right - view.left : 0;
    const right = desktop && !left ? drawer.left - view.left : max.x;
    const bottom = desktop ? max.y : drawer.top - view.top;
    const insetX = Math.min(paddingX, (right - left) / 2);
    const insetY = Math.min(paddingY, bottom / 2);
    const delta = L.point(
      center.x - Math.max(left + insetX, Math.min(right - insetX, center.x)),
      center.y - Math.max(insetY, Math.min(bottom - insetY, center.y)),
    );
    if (delta.x || delta.y) map.panBy(delta, { animate: false });
  }

  function revealRecord(record) {
    function scrollIfNeeded() {
      if (!record.isConnected || panel.hidden) return;
      const viewport = content.getBoundingClientRect();
      const bounds = record.getBoundingClientRect();
      if (bounds.top < viewport.top || bounds.bottom > viewport.bottom) {
        content.scrollTop += bounds.top - viewport.top - 8;
      }
    }

    scrollIfNeeded();
    // Lazy photos above the result can grow the layout after the initial scroll.
    const precedingPhotos = [...content.querySelectorAll('img')].filter((image) =>
      record.contains(image) || Boolean(image.compareDocumentPosition(record) & Node.DOCUMENT_POSITION_FOLLOWING));
    const pending = precedingPhotos.filter((image) => !image.complete);
    for (const image of pending) image.loading = 'eager';
    if (pending.length) Promise.allSettled(pending.map((image) => image.decode())).then(scrollIfNeeded);
  }

  function open(path, household, { pan = true, recordId } = {}) {
    selected?.getElement()?.setAttribute('aria-pressed', 'false');
    selected = path;
    path.getElement().setAttribute('aria-pressed', 'true');
    title.textContent = household.address;
    photos.reset();
    const exterior = photos.thumbnail(household.exteriorPhoto, 'household-photo household-exterior', 'House exterior', { label: household.address });
    summary.replaceChildren(...[exterior, title.parentElement].filter(Boolean));
    const members = memberList(household.people ?? [], household.dogs ?? [], photos.thumbnail);
    const gallery = element('div', 'household-gallery');
    for (const entry of household.photos ?? []) {
      const caption = entry.caption?.trim() ?? '';
      const thumbnail = photos.thumbnail(entry, 'household-photo', 'Household photo', { label: caption, caption: true });
      if (!thumbnail) continue;
      const figure = element('figure', 'household-gallery-photo');
      figure.append(thumbnail);
      if (caption) figure.append(element('figcaption', 'household-photo-caption', caption));
      gallery.append(figure);
    }
    if (gallery.childElementCount) gallery.prepend(element('h3', 'household-gallery-heading', 'More photos'));
    content.replaceChildren(...[
      summary,
      members,
      gallery.childElementCount ? gallery : null,
    ].filter(Boolean));
    panel.hidden = false;
    content.scrollTop = 0;
    if (pan) keepHouseVisible();
    closeButton.focus({ preventScroll: true });
    if (recordId && members) {
      const record = [...members.children].find((item) => item.dataset.recordId === recordId);
      if (record) revealRecord(record);
    }
  }

  closeButton.addEventListener('click', () => close());
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  map.getContainer().addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  map.on('resize', keepHouseVisible);

  // Exact building hits are handled by the existing path click. On touch,
  // only fall back to the nearest small footprint when the map got the tap.
  map.on('click', ({ containerPoint, originalEvent }) => {
    const isTouch = originalEvent?.pointerType === 'touch' || originalEvent?.sourceCapabilities?.firesTouchEvents;
    if (!isTouch && !matchMedia('(pointer: coarse)').matches) return;
    const view = map.getContainer().getBoundingClientRect();
    const x = view.left + containerPoint.x;
    const y = view.top + containerPoint.y;
    let nearest;
    let distance = Infinity;
    for (const entry of residences.values()) {
      const path = entry.path.getElement();
      if (!path?.isConnected) continue;
      const bounds = path.getBoundingClientRect();
      const tapWidth = Math.max(bounds.width, 44);
      const tapHeight = Math.max(bounds.height, 44);
      const dx = x - (bounds.left + bounds.width / 2);
      const dy = y - (bounds.top + bounds.height / 2);
      if (Math.abs(dx) > tapWidth / 2 || Math.abs(dy) > tapHeight / 2) continue;
      const delta = Math.hypot(dx, dy);
      if (delta < distance) {
        nearest = entry;
        distance = delta;
      }
    }
    if (nearest) open(nearest.path, nearest.household);
  });

  return {
    records() {
      return residences.values();
    },
    navigate(id, recordId) {
      const { path, household } = residences.get(id) ?? {};
      if (!path?.getElement()) return;
      map.stop();
      open(path, household, { pan: false, recordId });
      panel.classList.remove('household-panel-left');
      const zoom = Math.min(map.getMaxZoom(), Math.max(18, map.getZoom()));
      const panelBounds = panel.getBoundingClientRect();
      const desktop = !matchMedia('(max-width: 760px), (orientation: landscape) and (max-height: 500px) and (pointer: coarse)').matches;
      const mapBounds = map.getContainer().getBoundingClientRect();
      const offset = desktop ? L.point((mapBounds.right - panelBounds.left) / 2, 0)
        : L.point(0, (mapBounds.bottom - panelBounds.top) / 2);
      const center = map.unproject(map.project(path.getBounds().getCenter(), zoom).add(offset), zoom);
      const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (animate) {
        map.off('moveend', keepHouseVisible);
        map.once('moveend', keepHouseVisible);
        map.flyTo(center, zoom, { duration: .65 });
      } else {
        map.setView(center, zoom, { animate: false });
        keepHouseVisible();
      }
    },
    bind(path, source) {
      const household = { ...source };
      // Older local fixtures may omit IDs; explicit IDs remain stable if records are reordered.
      for (const [category, kind] of [['people', 'person'], ['dogs', 'dog']]) {
        household[category] = (source[category] ?? []).map((record, i) => ({
          ...record, id: record.id ?? `${source.id}-legacy-${kind}-${i + 1}`,
        }));
      }
      const tags = path.feature.properties;
      const streetAddress = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
      residences.set(household.id, { path, household, streetAddress });
      path.options.interactive = true;
      path.options.bubblingMouseEvents = false;
      path.on('click', () => open(path, household));
      path.on('add', () => {
        const trigger = path.getElement();
        trigger.setAttribute('tabindex', '0');
        trigger.setAttribute('role', 'button');
        trigger.setAttribute('aria-label', `View household at ${household.address}`);
        trigger.setAttribute('aria-pressed', 'false');
        trigger.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          open(path, household);
        });
      });
      path.on('remove', () => {
        if (selected === path) close({ restoreFocus: false });
      });
    },
  };
}
