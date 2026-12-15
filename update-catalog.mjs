import {writeFile} from 'node:fs/promises';

const shop = 'https://ca.shopatshowcase.com';
const limit = 250;
const items = new Map();
let complete = false;

for (let page = 1; page <= 100; page++) {
  const response = await fetch(shop + '/products.json?limit=' + limit + '&page=' + page, {
    signal: AbortSignal.timeout(45000),
    headers: {Accept: 'application/json'},
  });
  if (!response.ok) throw new Error('Showcase respondió ' + response.status + ' en la página ' + page);
  const {products} = await response.json();
  let newProducts = 0;
  for (const product of products) {
    for (const variant of product.variants) {
      const sku = variant.sku?.trim().toUpperCase();
      const cents = Math.round(Number(variant.price) * 100);
      if (!sku || !Number.isSafeInteger(cents) || cents < 0) continue;
      const photo = product.images.find(image => image.id === variant.image_id) || product.images[0];
      if (!items.has(variant.id)) newProducts++;
      items.set(variant.id,{
        sku, cents,
        title: product.title + (variant.title === 'Default Title' ? '' : ' · ' + variant.title),
        image: photo?.src || null,
        url: shop + '/products/' + product.handle + '?variant=' + variant.id,
      });
    }
  }
  console.log('Página ' + page + ', ' + items.size + ' variantes acumuladas');
  if (products.length < limit) {
    complete = true;
    break;
  }
  if (!newProducts) throw new Error('La paginación devolvió productos repetidos.');
}
if (!complete || !items.size) throw new Error('No se pudo completar el catálogo de Showcase.');
await writeFile('catalog.json',JSON.stringify({updatedAt:new Date().toISOString(),products:[...items.values()]}));
