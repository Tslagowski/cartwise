// This module is copied only into isolated fixture builds. DATABASES is supplied by the builder.
const NOW = Date.parse('2026-12-06T12:00:00Z');
const SAMPLE_PHOTO = (() => {
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 180;
  const context = canvas.getContext('2d');
  context.fillStyle = '#d8dfd4';
  context.fillRect(0, 0, 240, 180);
  context.fillStyle = '#55735e';
  context.fillRect(70, 30, 100, 120);
  return canvas.toDataURL('image/jpeg');
})();

function openDatabase(name, version, stores) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => {
      for (const store of stores) request.result.createObjectStore(store, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function seed(name, version, data) {
  const db = await openDatabase(name, version, Object.keys(data));
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(Object.keys(data), 'readwrite');
      const markerStore = tx.objectStore(Object.keys(data)[0]);
      const marker = markerStore.count();
      marker.onsuccess = () => {
        if (marker.result) return;
        for (const [store, records] of Object.entries(data)) {
          for (const record of records) tx.objectStore(store).add(record);
        }
      };
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function seedFixtures() {
  await seed(DATABASES.cartwise, 2, {
    settings: [{ id: 'fixture-sentinel', value: 'preserved' }],
    stores: [{ id: 'grocer', name: 'Sample Market', kind: 'grocery', onGroceries: true }, { id: 'shop', name: 'Sample Clothing', kind: 'shop', onGroceries: false }],
    products: [{ id: 'milk-product', name: 'Milk', brand: 'Sample dairy', category: 'Dairy & Eggs' }],
    trips: [{ id: 'trip', storeId: 'grocer', date: '2026-12-05', createdAt: NOW }],
    lines: [{ id: 'line', tripId: 'trip', productId: 'milk-product', price: 3.5, qty: 1, size: 1, unit: 'ct', onSale: false }],
    wants: [{ id: 'shirt', name: 'Linen shirt', brand: 'Sample label', category: 'Tops', details: 'M', notes: 'For warm days', image: SAMPLE_PHOTO, url: '', targetPrice: 40, priority: 'Medium', status: 'open', createdAt: NOW, v: 3 }],
    groceries: [{ id: 'milk', name: 'Milk', brand: 'Sample dairy', qty: '1 carton', aisle: 'Dairy & Eggs', store: 'Sample Market', status: 'need', createdAt: NOW, v: 3 }, { id: 'bread', name: 'Bread', brand: '', qty: '1 loaf', aisle: 'Bakery', store: 'Sample Market', status: 'cart', createdAt: NOW, v: 3 }, { id: 'eggs', name: 'Eggs', brand: '', qty: '', aisle: 'Dairy & Eggs', store: 'Sample Market', status: 'stocked', createdAt: NOW, v: 3 }],
  });
  const photoBytes = Uint8Array.from(atob(SAMPLE_PHOTO.split(',')[1]), (byte) => byte.charCodeAt(0)).buffer;
  await seed(DATABASES.wardrobe, 1, {
    pieces: [
      { id: 'owned-shirt', name: 'Everyday shirt', category: 'Tops', fitState: 'Fits now', ownership: 'Owned', photoBytes, createdAt: NOW },
      { id: 'owned-tee', name: 'Soft tee', category: 'Tops', fitState: 'Fits now', ownership: 'Owned', photoBytes, createdAt: NOW + 1 },
      { id: 'candidate', name: 'Prospective layer', category: 'Layers', fitState: 'Fits now', ownership: 'Prospective', photoBytes, createdAt: NOW + 2 },
    ],
    outfits: [{ id: 'sample-outfit', name: 'Weekend layers', pieceIds: ['owned-shirt', 'owned-tee', 'candidate'], updatedAt: NOW }],
  });
}
