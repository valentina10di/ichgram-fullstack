import { io, Socket } from 'socket.io-client';

const SOCKET_URL: string =
  import.meta.env.VITE_BACKEND_URL ||
  import.meta.env.VITE_API_URL?.replace(/\/api\/?$/, '') ||
  'http://localhost:5000';


let activeChatRoomId: string | null = null;

export const socket: Socket = io(SOCKET_URL, {
  withCredentials: true,
  autoConnect: false,
});

export const connectSocket = (userId?: string): void => {
  const token = localStorage.getItem('token');
  if (token) {
    socket.auth = { token };
  }

  if (!socket.connected) {
    socket.connect();
  }

  const syncRooms = (): void => {
    if (userId) {
      socket.emit('joinRoom', userId);
    }
    if (activeChatRoomId) {
      socket.emit('joinRoom', activeChatRoomId);
    }
  };

  if (socket.connected) {
    syncRooms();
  } else {
    socket.once('connect', syncRooms);
  }
};

export const joinChatRoom = (roomId: string): void => {
  activeChatRoomId = roomId;

  if (!socket.connected) {
    connectSocket();
  }

  const emitRoomJoin = (): void => {
    socket.emit('joinRoom', roomId);
  };

  if (socket.connected) {
    emitRoomJoin();
  } else {
    socket.once('connect', emitRoomJoin);
  }
};

export const disconnectSocket = (): void => {
  activeChatRoomId = null;

  if (socket.connected) {
    socket.disconnect();
  }
};





