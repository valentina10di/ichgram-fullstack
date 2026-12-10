import mongoose, { Document, Schema } from 'mongoose';

export type NotificationType = 'like' | 'comment' | 'follow' | 'message';

export interface INotification extends Document {
  recipient: mongoose.Types.ObjectId;
  sender: mongoose.Types.ObjectId;
  type: NotificationType;
  post?: mongoose.Types.ObjectId;
  story?: mongoose.Types.ObjectId;
  text?: string;
  read: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    recipient: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient reference is required'],
    },
    sender: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Sender reference is required'],
    },
  type: {
      type: String,
      enum: {
        values: ['like', 'comment', 'follow', 'message'],
        message: 'Invalid notification type',
      },
      required: [true, 'Notification type is required'],
    },
    post: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
    },
  
    story: {
      type: Schema.Types.ObjectId,
      ref: 'Story',
    },
  
    text: {
      type: String,
      trim: true,
      maxlength: [500, 'Notification text cannot exceed 500 characters'],
    },
    read: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

notificationSchema.index({ recipient: 1, read: 1, createdAt: -1 });

const Notification = mongoose.model<INotification>('Notification', notificationSchema);
export default Notification;