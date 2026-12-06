const iconPaths = {
  dogs: '<path d="m4 13-2-4m2 4c3-2 7-2 11-1l2-5 2 1 1 3 2 1-2 3-4 1-1 4m-9 0 1-5m4 0 1 5M19 11h.1"/>',
  email: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="m4 8 8 6 8-6"/>',
  phone: '<path d="M8 4 5 5c-3 2 1 9 5 13s9 4 10 1l1-3-5-2-2 2c-3-1-5-3-6-6l2-2z"/>',
};

export function householdIcon(name) {
  const node = document.createElement('span');
  node.className = 'household-icon';
  node.setAttribute('aria-hidden', 'true');
  node.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${iconPaths[name]}</svg>`;
  return node;
}
