import 'dotenv/config';
import fs from 'fs';
import prisma from '../src/lib/prisma.js';
import { resolvePdfPath } from '../src/services/predefinedPdf.service.js';
import { uploadPdfBufferToCloudinary } from '../src/services/cloudinary.service.js';

const DRY_RUN = process.argv.includes('--dry-run');

async function migrateActPdfs() {
  console.log(`\n🚀 Starting ActPdf migration to Cloudinary (${DRY_RUN ? 'DRY RUN' : 'APPLY'})...\n`);

  const allPdfs = await prisma.actPdf.findMany({
    orderBy: { createdAt: 'asc' }
  });

  console.log(`Found ${allPdfs.length} total ActPdf record(s).`);

  let migrated = 0;
  let skippedRemote = 0;
  let missingLocal = 0;
  let failed = 0;

  // Cache by resolved local path so duplicate ActPdf rows pointing to the same file only upload once
  const uploadedCache = new Map();

  for (const pdf of allPdfs) {
    if (!pdf.filePath) {
      missingLocal++;
      continue;
    }

    if (pdf.filePath.startsWith('http://') || pdf.filePath.startsWith('https://')) {
      skippedRemote++;
      continue;
    }

    const localPath = resolvePdfPath(pdf.filePath);
    if (!localPath || !fs.existsSync(localPath)) {
      console.warn(`⚠️  Missing local file for ActPdf ${pdf.id} (${pdf.fileName}): ${pdf.filePath}`);
      missingLocal++;
      continue;
    }

    const stats = fs.statSync(localPath);
    if (stats.size > 10 * 1024 * 1024) {
      console.warn(`⚠️  File exceeds 10MB (${(stats.size / (1024 * 1024)).toFixed(2)} MB): ${pdf.fileName}`);
    }

    if (DRY_RUN) {
      console.log(`[DRY RUN] Would upload "${pdf.fileName}" (${(stats.size / 1024).toFixed(1)} KB) -> update ActPdf ${pdf.id}`);
      migrated++;
      continue;
    }

    try {
      let cloudUrl = uploadedCache.get(localPath);
      if (!cloudUrl) {
        const buffer = fs.readFileSync(localPath);
        const uploaded = await uploadPdfBufferToCloudinary(buffer, pdf.fileName);
        cloudUrl = uploaded.url;
        uploadedCache.set(localPath, cloudUrl);
        console.log(`✅ Uploaded "${pdf.fileName}" (${(stats.size / 1024).toFixed(1)} KB) -> ${cloudUrl}`);
      } else {
        console.log(`♻️  Reused uploaded URL for "${pdf.fileName}" (ActPdf ${pdf.id})`);
      }

      await prisma.actPdf.update({
        where: { id: pdf.id },
        data: { filePath: cloudUrl }
      });
      migrated++;
    } catch (err) {
      console.error(`❌ Failed for ActPdf ${pdf.id} (${pdf.fileName}):`, err.message);
      failed++;
    }
  }

  console.log('\n--- Migration Summary ---');
  console.log(`Total records   : ${allPdfs.length}`);
  console.log(`Already remote  : ${skippedRemote}`);
  console.log(`Migrated        : ${migrated}`);
  console.log(`Missing on disk : ${missingLocal}`);
  console.log(`Failed          : ${failed}`);
}

migrateActPdfs()
  .catch((err) => {
    console.error('Migration error:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
