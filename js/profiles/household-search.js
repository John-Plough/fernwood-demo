import { localPhotoSource } from './photo-viewer.js';
import { householdIcon } from './household-icon.js';
import { buildHouseholdSearchIndex, searchHouseholds } from './household-search-index.js';

export function installHouseholdSearch(root, households, selectHousehold) {
  const index = buildHouseholdSearchIndex(households);
  if (!index.length) return;

  const input = root.querySelector('input');
  const clear = root.querySelector('button');
  const popup = root.querySelector('.search-popup');
  const list = popup.querySelector('[role="listbox"]');
  const status = popup.querySelector('[role="status"]');
  let matches = [];
  let active = -1;

  function fitResults() {
    if (popup.hidden) return;
    const viewport = window.visualViewport;
    const visibleBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
    const available = visibleBottom - popup.getBoundingClientRect().top - 8;
    popup.style.setProperty('--search-visible-space', `${Math.max(0, available)}px`);
  }

  function dismiss() {
    popup.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }

  function highlight(index) {
    active = index;
    for (const [i, option] of [...list.children].entries()) {
      option.setAttribute('aria-selected', String(i === index));
    }
    const option = list.children[index];
    input.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  }

  function choose(entry) {
    dismiss();
    selectHousehold(entry.id, entry.recordId);
  }

  function render() {
    list.replaceChildren();
    clear.hidden = !input.value;
    dismiss();
    if (!input.value.trim()) return;
    matches = searchHouseholds(index, input.value);
    const labelCounts = new Map();
    const spokenLabels = matches.map(({ kind, label, address }) => {
      if (kind === 'address') return `Address: ${label}`;
      return `${kind === 'dog' ? 'Dog' : 'Person'}: ${label}, ${address}`;
    });
    for (const label of spokenLabels) labelCounts.set(label, (labelCounts.get(label) ?? 0) + 1);
    const spokenOccurrences = new Map();
    for (const [i, entry] of matches.entries()) {
      const option = document.createElement('li');
      option.id = `household-result-${i}`;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const spokenLabel = spokenLabels[i];
      const occurrence = (spokenOccurrences.get(spokenLabel) ?? 0) + 1;
      spokenOccurrences.set(spokenLabel, occurrence);
      const total = labelCounts.get(spokenLabel);
      option.setAttribute('aria-label', total > 1 ? `${spokenLabel}, match ${occurrence} of ${total}` : spokenLabel);
      const src = localPhotoSource(entry.photo);
      if (src) {
        const thumbnail = document.createElement('img');
        thumbnail.className = 'search-result-photo';
        thumbnail.alt = '';
        thumbnail.loading = 'lazy';
        thumbnail.addEventListener('error', () => thumbnail.remove(), { once: true });
        thumbnail.src = src;
        option.append(thumbnail);
      }

      const details = document.createElement('div');
      details.className = 'search-result-details';
      const label = document.createElement('span');
      label.className = 'search-result-name';
      if (entry.kind === 'dog') label.append(householdIcon('dogs'));
      const name = document.createElement('span');
      name.textContent = entry.label;
      label.append(name);
      details.append(label);
      if (entry.kind !== 'address') {
        const address = document.createElement('span');
        address.className = 'search-result-address';
        address.textContent = entry.address;
        details.append(address);
      }
      option.append(details);
      option.addEventListener('mousedown', (event) => event.preventDefault());
      option.addEventListener('click', () => choose(entry));
      list.append(option);
    }
    status.textContent = matches.length ? '' : 'No matches found.';
    status.hidden = Boolean(matches.length);
    popup.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    fitResults();
  }

  window.visualViewport?.addEventListener('resize', fitResults);
  window.visualViewport?.addEventListener('scroll', fitResults);
  window.addEventListener('resize', fitResults);
  input.addEventListener('input', render);
  input.addEventListener('focus', render);
  root.addEventListener('focusout', (event) => {
    if (!root.contains(event.relatedTarget)) dismiss();
  });
  document.addEventListener('pointerdown', (event) => {
    if (!root.contains(event.target)) dismiss();
  });
  clear.addEventListener('click', () => {
    input.value = '';
    input.focus();
    render();
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !popup.hidden) {
      event.preventDefault();
      dismiss();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (popup.hidden) render();
      if (popup.hidden || !matches.length) return;
      event.preventDefault();
      const next = event.key === 'ArrowDown' ? Math.min(active + 1, matches.length - 1)
        : active < 0 ? matches.length - 1 : Math.max(0, active - 1);
      highlight(next);
    } else if (event.key === 'Enter' && !popup.hidden && matches.length) {
      event.preventDefault();
      choose(matches[Math.max(0, active)]);
    }
  });
  root.hidden = false;
}
