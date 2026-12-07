// Trusted runtime provides page and expect. All interactions use disposable sample data.
exports.setup = async ({ page }) => {
  await page.addInitScript(() => {
    const NativeDate = Date;
    const now = NativeDate.parse('2026-12-06T12:00:00Z');
    globalThis.Date = class extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    };
  });
};

async function openTab(page, tab) {
  await page.locator(`[data-tab="${tab}"]`).click();
}

exports.ready = async ({ page, caseId }) => {
  if (['groceries', 'wishlist', 'stores'].includes(caseId)) await page.locator('[data-gtoggle="milk"]').waitFor();
  if (caseId === 'wishlist') {
    await openTab(page, 'wishlist');
    await page.locator('[data-want="shirt"] .title').click();
    await page.locator('#sheet input[name="name"]').waitFor();
  } else if (caseId === 'stores') {
    await page.locator('#settings-btn').click();
    await page.getByRole('button', { name: 'Manage stores' }).click();
    await page.locator('[data-store-row="Sample Market"]').waitFor();
  } else if (caseId === 'outfit') {
    await page.locator('#outfits-tab').click();
    await page.getByRole('button', { name: /Weekend layers/ }).click();
    await page.locator('#board-grid img').first().waitFor();
  } else {
    await page.locator(caseId === 'closet' ? '#closet-grid img' : '[data-gtoggle="milk"]').first().waitFor();
  }
  await page.evaluate(async () => {
    await Promise.all([...document.images].map((image) => image.decode().catch(() => {})));
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth) throw new Error('Page overflows horizontally.');
  });
};

async function navigate(page, origin) {
  await exports.setup({ page });
  await page.goto(origin);
  await page.locator('[data-gtoggle="milk"]').waitFor();
}

exports.flows = {
  navigation: async ({ page, expect, origin }) => {
    await navigate(page, origin);
    for (const [tab, title] of [['wishlist', 'Wishlist'], ['prices', 'Prices'], ['groceries', 'Groceries']]) {
      await openTab(page, tab);
      await expect(page.locator('#title')).toHaveText(title);
    }
    await page.locator('#settings-btn').click();
    await page.getByRole('link', { name: 'Wardrobe Preview' }).click();
    await expect(page.locator('#closet-grid img').first()).toBeVisible();
    await expect(page.locator('.notice')).toContainText('Experimental');
    await page.locator('#outfits-tab').click();
    await expect(page.locator('#outfits-title')).toBeVisible();
    await expect(page.locator('.notice')).toContainText('Local · not backed up');
    await navigate(page, origin);
    for (const width of [375, 390, 430]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
  },
  'wish-edit': async ({ page, expect, origin }) => {
    await navigate(page, origin);
    await openTab(page, 'wishlist');
    await page.locator('#add-btn').click();
    const form = page.locator('#sheet');
    // A mobile dialog can still be moving/focusing while fill() is actionable.
    // Click each field first so WebKit settles its position and focus before typing.
    for (const [name, value] of [['name', 'Trial linen shirt'], ['brand', 'Sample maker'], ['details', 'M, green']]) {
      const input = form.locator(`[name="${name}"]`);
      await input.click();
      await expect(input).toBeFocused();
      await input.fill(value);
      await expect(input).toHaveValue(value);
    }
    const details = form.locator('[name="details"]');
    // Commit the mobile text field before scrolling to the category chips.
    await details.press('Tab');
    await expect(details).toHaveValue('M, green');
    await form.locator('label.chip').filter({ hasText: /^Tops$/ }).click();
    await expect(form.locator('[name="name"]')).toHaveValue('Trial linen shirt');
    await expect(form.locator('[name="brand"]')).toHaveValue('Sample maker');
    await expect(details).toHaveValue('M, green');
    await expect(form.locator('[name="category"][value="Tops"]')).toBeChecked();
    await form.locator('[data-save]').click();
    await expect(form).not.toBeVisible();
    await page.getByText('Trial linen shirt', { exact: true }).click();
    await expect(form.locator('[name="details"]')).toHaveValue('M, green');
    await form.locator('[name="name"]').fill('Edited linen shirt');
    await form.locator('[data-save]').click();
    await page.reload();
    await page.getByText('Edited linen shirt', { exact: true }).click();
    await expect(form.locator('[name="name"]')).toHaveValue('Edited linen shirt');
    await expect(form.locator('[name="category"][value="Tops"]')).toBeChecked();
  },
  'store-visibility': async ({ page, expect, origin }) => {
    await navigate(page, origin);
    await page.locator('#settings-btn').click();
    await page.getByRole('button', { name: 'Manage stores' }).click();
    const toggle = page.locator('[data-groc-toggle="Sample Market"]');
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(toggle).not.toBeChecked();
    const result = await page.evaluate(async () => {
      const { getAll } = await import('./src/db.js');
      return { stores: await getAll('stores'), trips: await getAll('trips'), settings: await getAll('settings') };
    });
    expect(result.stores.find((store) => store.id === 'grocer').onGroceries).toBe(false);
    expect(result.trips.find((trip) => trip.id === 'trip').storeId).toBe('grocer');
    expect(result.settings.find((setting) => setting.id === 'fixture-sentinel').value).toBe('preserved');
    await page.reload();
    await expect(page.locator('[data-store-filter="Sample Market"]')).toHaveCount(0);
  },
  'wardrobe-save': async ({ page, expect, origin }) => {
    await exports.setup({ page });
    await page.goto(origin + 'experimental/wardrobe/');
    await page.locator('#add-piece').click();
    await page.getByLabel('Name', { exact: true }).fill('Trial layer');
    await page.getByLabel('Category').selectOption('Layers');
    await page.getByLabel('Fit state').selectOption('Fits now');
    await page.getByLabel('Ownership').selectOption('Prospective');
    const image = await page.evaluate(async () => {
      const { DATABASES } = await import('../../fixtures.js');
      const db = await new Promise((resolve) => {
        const request = indexedDB.open(DATABASES.wardrobe);
        request.onsuccess = () => resolve(request.result);
      });
      const piece = await new Promise((resolve) => {
        const request = db.transaction('pieces').objectStore('pieces').get('owned-shirt');
        request.onsuccess = () => resolve(request.result);
      });
      db.close();
      return Array.from(new Uint8Array(piece.photoBytes));
    });
    await page.locator('#photo').setInputFiles({ name: 'sample.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(image) });
    await page.locator('#photo-preview').waitFor();
    await page.getByRole('button', { name: 'Save piece' }).click();
    await expect(page.getByText('Piece saved.', { exact: true })).toBeVisible();
    await page.locator('#outfits-tab').click();
    await page.getByRole('button', { name: 'Create outfit' }).click();
    await page.getByLabel('Outfit name').fill('Trial outfit');
    for (const name of ['Everyday shirt', 'Soft tee', 'Trial layer']) {
      await page.locator('#picker-grid').getByRole('button', { name: new RegExp(name) }).click();
    }
    for (const width of [375, 390, 430]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    }
    await page.getByRole('button', { name: 'Save outfit' }).click();
    await expect(page.getByText('Outfit saved.', { exact: true })).toBeVisible();
    await page.reload();
    await page.locator('#outfits-tab').click();
    await page.getByRole('button', { name: /Trial outfit/ }).click();
    await expect(page.locator('#board-grid button')).toHaveCount(3);
    await expect(page.locator('#board-grid').getByText('Prospective', { exact: true })).toBeVisible();
    expect(await page.locator('#board-grid img').evaluateAll((images) => images.every((image) => image.complete && image.naturalWidth > 0))).toBe(true);
  },
};
