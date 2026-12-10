import mongoose, { Document, Schema } from 'mongoose';

// Интерфейс одной быстрой реакции-эмодзи на историю
export interface IStoryReaction {
  user: mongoose.Types.ObjectId;
  emoji: string;
  createdAt: Date;
}

export interface IStory extends Document {
  author: mongoose.Types.ObjectId;
  image: string;
  caption?: string;
  viewers: mongoose.Types.ObjectId[];
  likes: mongoose.Types.ObjectId[];
  reactions: IStoryReaction[];
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const storyReactionSchema = new Schema<IStoryReaction>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    emoji: {
      type: String,
      required: true,
      trim: true,
      maxlength: [16, 'Emoji reaction is too long'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    _id: false,
  }
);

const storySchema = new Schema<IStory>(
  {
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author is required'],
      index: true,
    },
    image: {
      type: String,
      required: [true, 'Story image is required'],
      trim: true,
    },
    caption: {
      type: String,
      default: '',
      maxlength: [500, 'Caption cannot exceed 500 characters'],
      trim: true,
    },

    viewers: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: 'User',
        },
      ],
      default: [],
    },

    likes: {
      type: [
        {
          type: Schema.Types.ObjectId,
          ref: 'User',
        },
      ],
      default: [],
    },

    reactions: {
      type: [storyReactionSchema],
      default: [],
    },

    expiresAt: {
      type: Date,
      required: [true, 'Expiration date is required'],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

storySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Story = mongoose.model<IStory>('Story', storySchema);
export default Story;