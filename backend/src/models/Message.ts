import mongoose, { Document, Schema } from 'mongoose';

export interface IMessageReaction {
  emoji: string;
  userId: mongoose.Types.ObjectId;
}

export interface IMessage extends Document {
  sender: mongoose.Types.ObjectId;
  recipient?: mongoose.Types.ObjectId;
  room?: string;
  text: string;
  reactions: IMessageReaction[];
  read: boolean;
  readAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const messageReactionSchema = new Schema<IMessageReaction>(
  {
    emoji: {
      type: String,
      required: [true, 'Reaction emoji is required'],
      trim: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Reaction user reference is required'],
    },
  },
  { _id: false }
);

const messageSchema = new Schema<IMessage>(
  {
    sender: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender reference is required'],
    },
    recipient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
  
    room: {
      type: String,
      trim: true,
      maxlength: [100, 'Room name cannot exceed 100 characters'],
    },
    text: {
      type: String,
      required: [true, 'Message text is required'],
      trim: true,
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
    },
    reactions: {
      type: [messageReactionSchema],
      default: [],
    },
    read: {
      type: Boolean,
      default: false,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

messageSchema.index({
  sender: 1,
  recipient: 1,
  createdAt: -1,
});

const Message = mongoose.model<IMessage>('Message', messageSchema);
export default Message;



