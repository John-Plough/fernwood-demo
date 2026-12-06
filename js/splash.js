// Existing demo bookmarks still lead directly to the interactive map.
if (new URLSearchParams(location.search).get('demo') === '1') {
  location.replace(new URL(`map.html${location.search}${location.hash}`, location.href));
} else {
  const link = document.querySelector('#open-note');
  const dialog = document.querySelector('#note-from-john');
  const paper = dialog.querySelector('.note-content');
  link.addEventListener('click', (event) => {
    event.preventDefault();
    dialog.showModal();
    paper.scrollTop = 0;
    dialog.querySelector('#note-title').focus({ preventScroll: true });
  });
  dialog.querySelector('#close-note').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => link.focus({ preventScroll: true }));
}
