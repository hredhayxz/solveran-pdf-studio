/**
 * Builds a realistic test document: mixed fonts, a raster image and a form
 * field — closer to a real-world PDF than the plain fixtures.
 */
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const here = dirname(fileURLToPath(import.meta.url));

const doc = await PDFDocument.create();
const helvetica = await doc.embedFont(StandardFonts.Helvetica);
const times = await doc.embedFont(StandardFonts.TimesRoman);
const page = doc.addPage([595.28, 841.89]);
page.drawText('Quarterly Report', { x: 60, y: 770, size: 28, font: helvetica, color: rgb(0.05, 0.2, 0.5) });
page.drawText('Prepared for the board — confidential.', { x: 60, y: 730, size: 14, font: times, color: rgb(0.1, 0.1, 0.1) });
page.drawText('Revenue grew 18% year over year.', { x: 60, y: 690, size: 12, font: times });
page.drawRectangle({ x: 60, y: 560, width: 200, height: 100, color: rgb(0.85, 0.2, 0.2) });

// A real raster image inside the page.
const png = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);
const image = await doc.embedPng(png);
page.drawImage(image, { x: 320, y: 560, width: 120, height: 120 });

const form = doc.getForm();
const field = form.createTextField('company');
field.addToPage(page, { x: 60, y: 500, width: 220, height: 22 });
form.updateFieldAppearances(helvetica);

const page2 = doc.addPage([595.28, 841.89]);
page2.drawText('Appendix', { x: 60, y: 770, size: 22, font: helvetica });
page2.drawText('Numbers in the appendix are unaudited.', { x: 60, y: 730, size: 12, font: times });

writeFileSync(join(here, 'fixtures', 'rich.pdf'), await doc.save());
console.log('wrote e2e/fixtures/rich.pdf');
