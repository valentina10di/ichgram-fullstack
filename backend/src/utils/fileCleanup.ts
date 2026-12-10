import fs from 'node:fs';
import path from 'node:path';


export function deleteLocalUploadFile(fileUrl?: string | null): void {
 
  if (!fileUrl || !fileUrl.startsWith('/uploads/')) {
    return;
  }

  const relativePath = fileUrl.replace(/^\/+/, '');

  const fullPath = path.resolve(process.cwd(), relativePath);

  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}