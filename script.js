let catalogPromise;

function getCatalog() {
  catalogPromise ??= (async () => {
    const response = await fetch('./catalog.json', {
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('The catalogue is not available yet.');

    const catalog = await response.json();
    byId('catalogDate').textContent = 'Catalogue updated ' +
      new Date(catalog.updatedAt).toLocaleString('en-CA', {
        timeZone: 'America/Vancouver',
        dateStyle: 'medium',
        timeStyle: 'short',
      }) + ' (Vancouver).';
    return catalog;
  })().catch(error => {
    catalogPromise = undefined;
    throw error;
  });
  return catalogPromise;
}

const byId = id => document.getElementById(id);
const key = 'showcase-floor-v1';
const cash = new Intl.NumberFormat('en-CA', {style: 'currency', currency: 'CAD'});
const shelf = byId('shelf');
const notice = byId('notice');

let data = {labels: [], counts: [], shelf: ''};
try {
  data = JSON.parse(localStorage.getItem(key)) || data;
} catch {
  notice.textContent = 'Could not load the data saved in this browser.';
}
shelf.value = data.shelf;

function save(next, message) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
    data = next;
    notice.textContent = message;
    refresh();
  } catch {
    notice.textContent = 'Could not save. Check your browser storage.';
  }
}

shelf.onchange = () => save({...data, shelf: shelf.value.trim()}, '');

function currentShelf() {
  const name = shelf.value.trim().toUpperCase();
  if (!name) {
    notice.textContent = 'Enter the current shelf name.';
    shelf.focus();
  }
  return name;
}

function el(tag, text, className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function action(text, callback) {
  const button = el('button', text);
  button.type = 'button';
  button.onclick = callback;
  return button;
}

function inputWithLabel(label, options) {
  const field = el('label', label);
  const input = document.createElement('input');
  Object.assign(input, options);
  field.append(input);
  return [field, input];
}

function productCard(product) {
  const card = el('article', '', 'card');
  const heading = el('div', '', 'product');
  const media = el('small', 'Image unavailable');

  if (product.image) {
    const image = document.createElement('img');
    image.src = new URL(product.image, 'https://ca.shopatshowcase.com').href;
    image.alt = product.title;
    image.onerror = () => image.replaceWith(el('small', 'Image unavailable'));
    media.replaceChildren(image);
  }

  const details = el('div', '');
  const link = el('a', 'View on Showcase');
  link.href = product.url;
  link.target = '_blank';
  link.rel = 'noopener';
  details.append(
    el('strong', product.title),
    el('p', 'SKU ' + product.sku),
    el('p', cash.format(product.cents / 100) + ' CAD online', 'price'),
    link,
  );
  heading.append(media, details);

  const fields = el('fieldset', '', 'row');
  const [countField, count] = inputWithLabel('Units on this shelf', {
    type: 'number',
    min: 0,
    max: 999999,
    step: 1,
    placeholder: 'e.g. 6',
  });

  fields.append(
    countField,
    action('Add to pending labels', () => {
      const location = currentShelf();
      if (!location) return;

      if (data.labels.some(item => item.sku === product.sku && item.shelf === location)) {
        notice.textContent = 'This SKU already has a pending label for ' + location + '.';
        return;
      }

      const labels = [...data.labels, {...product, shelf: location}];
      save({...data, labels}, 'Label added for ' + location + '.');
    }),
    action('Save count', () => {
      const location = currentShelf();
      if (!location) return;

      if (count.value === '' || !count.checkValidity()) {
        count.reportValidity();
        notice.textContent = 'Enter a whole number of units, including 0.';
        count.focus();
        return;
      }

      const counts = data.counts.filter(
        item => item.sku !== product.sku || item.shelf !== location,
      );
      counts.push({...product, shelf: location, quantity: Number(count.value)});
      save({...data, counts}, 'Count saved for ' + location + '.');
    }),
  );

  card.append(heading, fields);
  return card;
}

byId('mode').onchange = () => {
  byId('query').placeholder = byId('mode').value === 'sku'
    ? 'e.g. 43200'
    : 'e.g. Jellyfish';
};

byId('lookup').onsubmit = async event => {
  event.preventDefault();
  const q = byId('query').value.trim();
  if (!q) return;

  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  const results = byId('results');
  results.replaceChildren();
  notice.textContent = 'Searching Showcase…';

  try {
    const catalog = await getCatalog();
    const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const terms = normalize(q).split(/\s+/);
    const items = byId('mode').value === 'sku'
      ? catalog.products.filter(product => product.sku === q.toUpperCase())
      : catalog.products.filter(product => terms.every(term => normalize(product.title).includes(term)));

    results.replaceChildren(...items.slice(0, 30).map(productCard));

    if (!items.length) {
      notice.textContent = 'No results. Check the SKU or try searching by name.';
    } else if (items.length > 30) {
      notice.textContent = 'Showing 30 of ' + items.length +
        ' matches. Narrow your search to see more relevant results.';
    } else {
      notice.textContent = 'Results from Showcase Canada';
    }
  } catch {
    notice.textContent = 'Could not load the Showcase catalogue. Try again.';
  } finally {
    button.disabled = false;
  }
};

function totals() {
  const grouped = new Map();

  for (const item of data.counts) {
    if (!grouped.has(item.sku)) {
      grouped.set(item.sku, {
        sku: item.sku,
        title: item.title,
        total: 0,
        locations: [],
      });
    }

    const group = grouped.get(item.sku);
    group.total += item.quantity;
    group.locations.push(item);
  }

  return [...grouped.values()].sort((a, b) => a.title.localeCompare(b.title));
}

function refresh() {
  const labelList = byId('labelList');
  const countList = byId('countList');
  labelList.replaceChildren();
  countList.replaceChildren();

  for (const item of data.labels) {
    const entry = el('div', '', 'entry');
    entry.append(
      el('strong', item.sku + ' · ' + item.title),
      el('p', 'Shelf ' + item.shelf),
      action('Mark as printed', () => {
        const labels = data.labels.filter(
          current => current.sku !== item.sku || current.shelf !== item.shelf,
        );
        save({...data, labels}, 'Label marked as printed.');
      }),
    );
    labelList.append(entry);
  }

  for (const group of totals()) {
    const entry = el('div', '', 'entry');
    entry.append(
      el('strong', group.sku + ' · ' + group.title),
      el('p', 'Floor total: ' + group.total),
    );

    for (const item of group.locations) {
      const row = el('div', '', 'entry');
      const [label, input] = inputWithLabel('Shelf ' + item.shelf, {
        type: 'number',
        min: 0,
        max: 999999,
        step: 1,
        required: true,
        value: item.quantity,
      });

      row.append(
        label,
        action('Update', () => {
          if (!input.reportValidity()) return;

          const counts = data.counts.map(current =>
            current.sku === item.sku && current.shelf === item.shelf
              ? {...current, quantity: Number(input.value)}
              : current,
          );
          save({...data, counts}, 'Count updated.');
        }),
        action('Remove entry', () => {
          if (!confirm('Remove the count for ' + item.sku + ' on ' + item.shelf + '?')) return;

          const counts = data.counts.filter(
            current => current.sku !== item.sku || current.shelf !== item.shelf,
          );
          save({...data, counts}, 'Entry removed.');
        }),
      );
      entry.append(row);
    }

    countList.append(entry);
  }

  if (!data.labels.length) labelList.append(el('p', 'No pending labels.'));
  if (!data.counts.length) countList.append(el('p', 'No floor counts recorded yet.'));

  byId('exportLabels').disabled = byId('print').disabled = !data.labels.length;
  byId('exportCounts').disabled = !data.counts.length;
}

function csv(filename, rows) {
  const encode = value => {
    const text = String(value);
    const safeText = /^\s*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safeText.replaceAll('"', '""') + '"';
  };

  const content = rows.map(row => row.map(encode).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF', content], {type: 'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

byId('exportLabels').onclick = () => csv('pending-labels.csv', [
  ['SKU', 'Product', 'Shelf'],
  ...data.labels.map(item => [item.sku, item.title, item.shelf]),
]);

byId('exportCounts').onclick = () => csv('floor-count.csv', [
  ['SKU', 'Product', 'Shelf', 'Units on Shelf', 'Floor Total by SKU'],
  ...totals().flatMap(group =>
    group.locations.map((item, index) => [
      group.sku,
      group.title,
      item.shelf,
      item.quantity,
      index === 0 ? group.total : '',
    ]),
  ),
]);

byId('print').onclick = () => window.print();

for (const tab of document.querySelectorAll('[data-view]')) {
  tab.onclick = () => {
    for (const button of document.querySelectorAll('[data-view]')) {
      const active = button === tab;
      button.setAttribute('aria-pressed', String(active));
      byId(button.dataset.view).hidden = !active;
    }
    notice.textContent = '';
  };
}

refresh();
