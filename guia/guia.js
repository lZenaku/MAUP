'use strict';

const index = document.getElementById('guide-index');
const compactIndex = matchMedia('(max-width: 900px)');
const themeToggle = document.getElementById('theme-toggle');
const printButton = document.getElementById('print-guide');
const clearChecklist = document.getElementById('clear-checklist');
const materials = [...document.querySelectorAll('#materials input')];
const glossaryFilter = document.getElementById('glossary-filter');
const glossaryItems = [...document.querySelectorAll('#glossary > div')];
const glossaryEmpty = document.getElementById('glossary-empty');
const checklistKey = 'maup_guia_materiales';
const themeKey = 'maup_guia_tema';

function readLocal(key, fallback = null) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeLocal(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // La guía sigue disponible cuando el navegador limita el almacenamiento.
  }
}

function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  themeToggle.setAttribute('aria-pressed', String(dark));
  themeToggle.setAttribute('aria-label', dark ? 'Modo claro' : 'Modo oscuro');
}

const savedTheme = readLocal(themeKey);
applyTheme(savedTheme ?? Boolean(readLocal('maup_v3')?.darkMode));
themeToggle.hidden = false;
themeToggle.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'dark';
  applyTheme(dark);
  writeLocal(themeKey, dark);
});

function resizeIndex() {
  index.open = !compactIndex.matches;
}
resizeIndex();
compactIndex.addEventListener('change', resizeIndex);
index.querySelector('nav').addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || !compactIndex.matches) return;
  index.open = false;
  const target = document.getElementById(link.hash.slice(1));
  target.tabIndex = -1;
  target.focus({preventScroll: true});
});

function element(tag, label, className) {
  const node = document.createElement(tag);
  if (label) node.textContent = label;
  if (className) node.className = className;
  return node;
}

function mapLink(label, url) {
  const link = element('a', label);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function renderRoutes() {
  const grid = document.getElementById('route-guide');
  for (const route of RUTAS) {
    const saturday = route.id === 'r1';
    const card = element('article', '', 'card route-card');
    card.dataset.day = saturday ? 'saturday' : 'sunday';
    const title = route.nombre || route.localidad || route.label.split(' — ')[1];
    card.append(element('p', saturday ? 'Sábado · UNSA' : 'Domingo', 'eyebrow'), element('h4', title));
    const methods = [];
    if (route.pc) {
      const count = Math.abs(route.pc.hasta - route.pc.desde) + 1;
      methods.push(count === 1 ? '1 punto de conteo' : count + ' puntos de conteo');
    }
    if (route.transecto) methods.push('1 transecto');
    card.append(
      element('p', route.zona + ' · Arequipa'),
      element('p', methods.join(' y ')),
      element('p', [route.codLocalidad, route.transecto?.codigo].filter(Boolean).join(' · '), 'route-code'),
      element('p', saturday ? '06:30 a. m. – 09:45 a. m.' : '05:30 a. m. o 06:00 a. m. – 09:00 a. m.', 'route-code')
    );
    if (route.pc) {
      const first = route.pc.prefijo + route.pc.desde;
      const last = route.pc.prefijo + route.pc.hasta;
      card.append(element('p', first === last ? first : first + ' a ' + last, 'route-code'));
    }
    if (route.pc?.maps) {
      const details = element('details');
      const links = element('ul', '', 'map-links');
      const step = route.pc.desde <= route.pc.hasta ? 1 : -1;
      for (let number = route.pc.desde; number !== route.pc.hasta + step; number += step) {
        const url = route.pc.maps['pc-' + number];
        if (!url) continue;
        const item = element('li');
        item.append(mapLink('PC-' + number, url));
        links.append(item);
      }
      details.append(element('summary', 'Mapas de los puntos de conteo'), links);
      card.append(details);
    }
    if (route.transecto?.maps) card.append(mapLink('Ver recorrido', route.transecto.maps));
    grid.append(card);
  }
}
renderRoutes();

const markedMaterials = readLocal(checklistKey, []);
for (const checkbox of materials) checkbox.checked = markedMaterials.includes(checkbox.value);
document.getElementById('materials').addEventListener('change', () => {
  writeLocal(checklistKey, materials.filter(checkbox => checkbox.checked).map(checkbox => checkbox.value));
});
clearChecklist.hidden = false;
clearChecklist.addEventListener('click', () => {
  for (const checkbox of materials) checkbox.checked = false;
  writeLocal(checklistKey, []);
});

function searchText(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLocaleLowerCase('es');
}

function filterGlossary() {
  const query = searchText(glossaryFilter.value);
  for (const item of glossaryItems) item.hidden = !searchText(item.textContent).includes(query);
  glossaryEmpty.hidden = glossaryItems.some(item => !item.hidden);
}
document.getElementById('glossary-search').hidden = false;
glossaryFilter.addEventListener('input', filterGlossary);

let printState;
window.addEventListener('beforeprint', () => {
  if (printState) return;
  const closed = [...document.querySelectorAll('.guide-content details:not([open])')];
  printState = {closed, query: glossaryFilter.value};
  for (const details of closed) details.open = true;
  glossaryFilter.value = '';
  filterGlossary();
});
window.addEventListener('afterprint', () => {
  if (!printState) return;
  for (const details of printState.closed) details.open = false;
  glossaryFilter.value = printState.query;
  filterGlossary();
  printState = null;
});
printButton.hidden = false;
printButton.addEventListener('click', () => window.print());
