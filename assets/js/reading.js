/* Progressive enhancement: the full article remains usable without JavaScript. */
(() => {
  const content = document.getElementById('article-content');
  const sidebar = document.querySelector('.reading-sidebar');
  const list = document.getElementById('toc-list');
  if (!content || !sidebar || !list) return;
  const headings = Array.from(content.querySelectorAll('h2, h3'))
    .filter(heading => !heading.closest('.tsfm, figure'));
  if (headings.length < 3) return;
  const links = new Map();
  headings.forEach((heading, index) => {
    if (!heading.id) {
      let id = `section-${index + 1}`;
      while (document.getElementById(id)) id += '-section';
      heading.id = id;
    }
    const item = document.createElement('li');
    if (heading.tagName === 'H3') item.className = 'toc-subsection';
    const link = document.createElement('a');
    link.href = '#' + encodeURIComponent(heading.id);
    link.textContent = heading.textContent;
    item.appendChild(link);
    list.appendChild(item);
    links.set(heading, link);
  });
  sidebar.hidden = false;
  let scheduled = false;
  const update = () => {
    let active = headings[0];
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top <= 150) active = heading;
    }
    links.forEach((link, heading) => {
      if (heading === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    scheduled = false;
  };
  window.addEventListener('scroll', () => {
    if (!scheduled) { scheduled = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
})();
