import express, { Application, Request, Response, NextFunction } from 'express';
import path from 'node:path';
import mongoose from 'mongoose';
import cors from 'cors';
import 'dotenv/config';
import http from 'http';
import { Server, Socket } from 'socket.io';
import errorMiddleware from './errors/errorMiddleware.js';
import appRouter from './routes/app.routes.js';

interface RequestWithIo extends Request {
  io?: Server;
}

const server: Application = express();
const httpServer = http.createServer(server);

const allowedOrigins: string[] = [
  'http://localhost:5173',
  ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL] : []),
];

const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  },
});

server.set('io', io);

const PORT: number = Number(process.env.PORT) || 5000;
const MONGO_URL: string = process.env.MONGO_URL || '';

server.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} is not allowed by CORS`));
      }
    },
    credentials: true,
  })
);
server.use(express.json({ limit: '10mb' }));
server.use(express.urlencoded({ limit: '10mb', extended: true }));

server.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

server.use((req: Request, _res: Response, next: NextFunction): void => {
  const reqWithIo = req as RequestWithIo;
  reqWithIo.io = io;
  next();
});

io.on('connection', (socket: Socket): void => {
  console.log(`Socket connected: ${socket.id}`);

  socket.on('joinRoom', (rawUserId: unknown): void => {
    if (typeof rawUserId !== 'string') {
      return;
    }
    const userId: string = rawUserId.trim();
    if (!userId) {
      return;
    }
    socket.join(userId);
  });

  socket.on('joinChatRoom', (rawRoomId: unknown): void => {
    if (typeof rawRoomId !== 'string') {
      return;
    }
    const roomId: string = rawRoomId.trim();
    if (!roomId) {
      return;
    }
    socket.join(roomId);
  });

  socket.on('leaveChatRoom', (rawRoomId: unknown): void => {
    if (typeof rawRoomId !== 'string') {
      return;
    }
    const roomId: string = rawRoomId.trim();
    if (!roomId) {
      return;
    }
    socket.leave(roomId);
  });

  socket.on('join_post', (rawPostId: unknown): void => {
    if (typeof rawPostId !== 'string') {
      return;
    }
    const postId: string = rawPostId.trim();
    if (!postId) {
      return;
    }
    socket.join(`post:${postId}`);
  });

  socket.on('leave_post', (rawPostId: unknown): void => {
    if (typeof rawPostId !== 'string') {
      return;
    }
    const postId: string = rawPostId.trim();
    if (!postId) {
      return;
    }
    socket.leave(`post:${postId}`);
  });

  socket.on('disconnect', (): void => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

server.use('/api', appRouter);

server.get('/', (_req: Request, res: Response): void => {
  res.send('ICHGRAM API is running!');
});

server.use(errorMiddleware);

const startServer = async (): Promise<void> => {
  try {
    if (!MONGO_URL) {
      throw new Error('MONGO_URL is not defined in .env file');
    }

    await mongoose.connect(MONGO_URL);
    console.log('Connected to MongoDB');

    httpServer.listen(PORT, (): void => {
      console.log(`Server is running at http://localhost:${PORT}`);
    });
  } catch (error: unknown) {
    if (error instanceof Error) {
      console.error(`Failed to start server: ${error.message}`);
    } else if (typeof error === 'string') {
      console.error(`Failed to start server (string error): ${error.toUpperCase()}`);
    } else {
      console.error('Failed to start server (unknown error):', error);
    }
    process.exit(1);
  }
};

startServer();












