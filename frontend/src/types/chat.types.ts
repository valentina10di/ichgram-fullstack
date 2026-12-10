import type { User } from './user.types.js';


export interface Message {
  _id: string;
  roomId: string;
  sender: User | string;
  text: string;
  isRead?: boolean;
  createdAt: string;
}

export interface Room {
  _id: string;
  participants: User[];
  lastMessage?: Message;
  updatedAt?: string;
}

export interface NotificationItem {
  _id: string;
  sender: User;
  type: 'like' | 'comment' | 'follow';
  post?: {
    _id: string;
    image: string;
  };
  isRead: boolean;
  createdAt: string;
}