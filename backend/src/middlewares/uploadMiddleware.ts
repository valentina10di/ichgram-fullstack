import fs from 'node:fs';
import path from 'node:path';
import multer, { FileFilterCallback } from 'multer';
import { Request } from 'express';

const POST_VIDEOS_DIR = path.resolve(process.cwd(), 'uploads', 'posts');

fs.mkdirSync(POST_VIDEOS_DIR, { recursive: true });

const ALLOWED_VIDEO_MIMETYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024;

const memoryStorage = multer.memoryStorage();

const videoDiskStorage = multer.diskStorage({
 
  destination: (_req: Request, _file: Express.Multer.File, cb) => {
    cb(null, POST_VIDEOS_DIR);
  },

  filename: (_req: Request, file: Express.Multer.File, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.mp4';
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `post-video-${uniqueSuffix}${ext}`);
  },
});


const imageOnlyFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback
): void => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
    return;
  }
  
  cb(new Error('Only images are allowed!'));
};


const videoOnlyFilter = (
  _req: Request,
  file: Express.Multer.File,
  cb: FileFilterCallback
): void => {
  if (ALLOWED_VIDEO_MIMETYPES.has(file.mimetype)) {
    cb(null, true);
    return;
  }

  cb(new Error('Only MP4, WebM, and MOV videos are allowed!'));
};

const imageUpload = multer({
  storage: memoryStorage,
  limits: { fileSize: MAX_IMAGE_SIZE_BYTES },
  fileFilter: imageOnlyFilter,
});

const videoUpload = multer({
  storage: videoDiskStorage,
  limits: { fileSize: MAX_VIDEO_SIZE_BYTES },
  fileFilter: videoOnlyFilter,
});


export const uploadAvatar = imageUpload.single('avatar');

export const uploadStoryImage = imageUpload.single('image');

export const uploadPostImage = imageUpload.single('image');

export const uploadPostVideo = videoUpload.single('image');







