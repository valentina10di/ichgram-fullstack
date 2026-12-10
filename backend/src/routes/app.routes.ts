import { Router } from 'express';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import postRoutes from './post.routes.js';
import likeRoutes from './like.routes.js';
import commentRoutes from './comment.routes.js';
import searchRoutes from './search.routes.js';
import messageRoutes from './message.routes.js';
import roomRoutes from './room.routes.js';
import followRoutes from './follow.routes.js';
import notificationRoutes from './notification.routes.js';
import exploreRoutes from './explore.routes.js';
import storyRoutes from './story.routes.js';

const appRouter = Router();

appRouter.use('/auth', authRoutes);
appRouter.use('/users', userRoutes);
appRouter.use('/posts', postRoutes);
appRouter.use('/likes', likeRoutes);
appRouter.use('/comments', commentRoutes);
appRouter.use('/search', searchRoutes);
appRouter.use('/messages', messageRoutes);
appRouter.use('/rooms', roomRoutes);
appRouter.use('/follows', followRoutes);
appRouter.use('/notifications', notificationRoutes);
appRouter.use('/explore', exploreRoutes);
appRouter.use('/stories', storyRoutes);

export default appRouter;