let catalogPromise;
function getCatalog() {
  catalogPromise ??= (async () => {
    const response = await fetch('./catalog.json', {signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('El catálogo aún no está disponible.');
    const catalog = await response.json();
    byId('catalogDate').textContent = 'Catálogo actualizado el ' +
      new Date(catalog.updatedAt).toLocaleString('es-CA',{timeZone:'America/Vancouver', dateStyle:'medium',timeStyle:'short'}) + ' (Vancouver).';
    return catalog;
  })().catch(error => { catalogPromise = undefined; throw error; });
  return catalogPromise;
}

const byId = id => document.getElementById(id);
const key = 'showcase-floor-v1';
const cash = new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'});
const shelf = byId('shelf');
const notice = byId('notice');
let data = {labels:[],counts:[],shelf:''};
try { data = JSON.parse(localStorage.getItem(key)) || data; }
catch { notice.textContent = 'No pudimos cargar los datos guardados en este navegador.'; }
shelf.value = data.shelf;

function save(next, message) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
    data = next;
    notice.textContent = message;
    refresh();
  } catch {
    notice.textContent = 'No se pudo guardar. Revisa el almacenamiento del navegador.';
  }
}

shelf.onchange = () => save({...data,shelf:shelf.value.trim()}, '');
function currentShelf() {
  const name = shelf.value.trim().toUpperCase();
  if (!name) {
    notice.textContent = 'Escribe el nombre del estante actual.';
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
  const button = el('button',text);
  button.type = 'button';
  button.onclick = callback;
  return button;
}
function inputWithLabel(label, options) {
  const field = el('label',label);
  const input = document.createElement('input');
  Object.assign(input,options);
  field.append(input);
  return [field,input];
}
function productCard(product) {
  const card = el('article','','card');
  const heading = el('div','','product');
  const media = el('small','Foto no disponible');
  if (product.image) {
    const image = document.createElement('img');
    image.src = new URL(product.image,'https://ca.shopatshowcase.com').href;
    image.alt = product.title;
    image.onerror = () => image.replaceWith(el('small','Foto no disponible'));
    media.replaceChildren(image);
  }
  const details = el('div','');
  const link = el('a','Ver en Showcase');
  link.href = product.url;
  link.target = '_blank';
  link.rel = 'noopener';
  details.append(el('strong',product.title),el('p','SKU ' + product.sku),el('p',cash.format(product.cents / 100) + ' CAD en línea','price'),link);
  heading.append(media,details);
  const fields = el('fieldset','','row');
  const [priceField,price] = inputWithLabel('Precio del tag (CAD)',{inputMode:'decimal',placeholder:'Ej. 4.99'});
  const [countField,count] = inputWithLabel('Piezas en el estante',{type:'number',min:0,max:999999,step:1,placeholder:'Ej. 6'});
  const output = el('output','');
  output.setAttribute('aria-live','polite');
  price.oninput = () => {
    const value = price.value.trim().replace(',','.');
    if (!value) return output.textContent = '';
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(value)) return output.textContent = 'Escribe un precio válido.';
    const difference = product.cents - Math.round(Number(value) * 100);
    output.textContent = difference === 0 ? 'El tag coincide con el precio en línea.' :
      'Diferencia de ' + cash.format(Math.abs(difference) / 100) + ' CAD. Confirma el precio de la sucursal.';
  };
  fields.append(priceField,countField,action('Agregar etiqueta pendiente', () => {
    const location = currentShelf();
    if (!location) return;
    if (data.labels.some(item => item.sku === product.sku && item.shelf === location)) {
      notice.textContent = 'Este SKU ya está pendiente en ' + location + '.';
      return;
    }
    save({...data, labels:[...data.labels,{...product,shelf:location}]},'Etiqueta agregada para ' + location + '.');
  }),action('Guardar conteo', () => {
    const location = currentShelf();
    if (!location) return;
    if (count.value === '' || !count.checkValidity()) {
      count.reportValidity();
      notice.textContent = 'Ingresa una cantidad entera de piezas, incluso 0.';
      count.focus();
      return;
    }
    const counts = data.counts.filter(item => item.sku !== product.sku || item.shelf !== location);
    save({...data, counts:[...counts,{...product,shelf:location,quantity:Number(count.value)}]},'Conteo guardado para ' + location + '.');
  }));
  card.append(heading,fields,output);
  return card;
}

byId('mode').onchange = () => {
  byId('query').placeholder = byId('mode').value === 'sku' ? 'Ej. 43200' : 'Ej. Jellyfish';
};

byId('lookup').onsubmit = async event => {
  event.preventDefault();
  const q = byId('query').value.trim();
  if (!q) return;
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  const results = byId('results');
  results.replaceChildren();
  notice.textContent = 'Buscando en Showcase…';
  try {
    const catalog = await getCatalog();
    const normalize = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const terms = normalize(q).split(/\s+/);
    const items = byId('mode').value === 'sku'
      ? catalog.products.filter(product => product.sku === q.toUpperCase())
      : catalog.products.filter(product => terms.every(term => normalize(product.title).includes(term)));
    results.replaceChildren(...items.slice(0, 30).map(productCard));
    notice.textContent = items.length ? (items.length > 30 ? 'Mostrando 30 de ' + items.length + ' coincidencias. Puedes precisar la búsqueda.' : 'Resultados de Showcase Canadá') : 'Sin resultados. Revisa el SKU o prueba buscando por nombre.';
  } catch (error) {
    notice.textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

function totals() {
  const grouped = new Map();
  for (const item of data.counts) {
    if (!grouped.has(item.sku)) grouped.set(item.sku,{sku:item.sku,title:item.title,total:0,locations:[]});
    const group = grouped.get(item.sku);
    group.total += item.quantity;
    group.locations.push(item);
  }
  return [...grouped.values()].sort((a,b) => a.title.localeCompare(b.title));
}
function refresh() {
  const labelList = byId('labelList');
  const countList = byId('countList');
  labelList.replaceChildren();
  countList.replaceChildren();
  for (const item of data.labels) {
    const entry = el('div','','entry');
    entry.append(el('strong',item.sku + ' · ' + item.title),el('p','Estante ' + item.shelf),
      action('Marcar como impresa', () => save({...data, labels:data.labels.filter(current =>
        current.sku !== item.sku || current.shelf !== item.shelf)},'Etiqueta marcada como impresa.')));
    labelList.append(entry);
  }
  for (const group of totals()) {
    const entry = el('div','','entry');
    entry.append(el('strong',group.sku + ' · ' + group.title),el('p','Total en piso: ' + group.total));
    for (const item of group.locations) {
      const row = el('div','','entry');
      const [label,input] = inputWithLabel('Estante ' + item.shelf,{type:'number',min:0,max:999999,step:1,required:true,value:item.quantity});
      row.append(label,action('Actualizar', () => {
        if (!input.reportValidity()) return;
        const counts = data.counts.map(current => current.sku === item.sku && current.shelf === item.shelf
          ? {...current,quantity:Number(input.value)} : current);
        save({...data,counts},'Conteo actualizado.');
      }),action('Quitar registro', () => {
        if (!confirm('¿Quitar el conteo de ' + item.sku + ' en ' + item.shelf + '?')) return;
        save({...data,counts:data.counts.filter(current => current.sku !== item.sku || current.shelf !== item.shelf)},'Registro eliminado.');
      }));
      entry.append(row);
    }
    countList.append(entry);
  }
  if (!data.labels.length) labelList.append(el('p','No hay etiquetas pendientes.'));
  if (!data.counts.length) countList.append(el('p','Todavía no hay piezas registradas.'));
  byId('exportLabels').disabled = byId('print').disabled = !data.labels.length;
  byId('exportCounts').disabled = !data.counts.length;
}

function csv(filename, rows) {
  const encode = value => {
    const text = String(value);
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"','""') + '"';
  };
  const blob = new Blob(['\uFEFF',rows.map(row => row.map(encode).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
byId('exportLabels').onclick = () => csv('etiquetas-pendientes.csv',[
  ['SKU','Producto','Estante'], ...data.labels.map(item => [item.sku,item.title,item.shelf]),
]);
byId('exportCounts').onclick = () => csv('conteo-de-piso.csv',[
  ['SKU','Producto','Estante','Piezas en estante','Total en piso por SKU'],
  ...totals().flatMap(group => group.locations.map((item,index) =>
    [group.sku,group.title,item.shelf,item.quantity,index === 0 ? group.total : ''])),
]);
byId('print').onclick = () => window.print();
for (const tab of document.querySelectorAll('[data-view]')) {
  tab.onclick = () => {
    for (const button of document.querySelectorAll('[data-view]')) {
      const active = button === tab;
      button.setAttribute('aria-pressed',String(active));
      byId(button.dataset.view).hidden = !active;
    }
    notice.textContent = '';
  };
}
refresh();
