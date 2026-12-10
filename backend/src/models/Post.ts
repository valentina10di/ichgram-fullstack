import mongoose, { Document, Schema } from 'mongoose';

export type PostMediaType = 'image' | 'video';

export interface IPost extends Document {
  author: mongoose.Types.ObjectId;
  image: string;
  posterUrl?: string;
  backdropColor?: string;
  mediaType: PostMediaType;
  title?: string;
  caption?: string;
  createdAt: Date;
  updatedAt: Date;
}

const postSchema = new Schema<IPost>(
  {
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Author is required'],
    },
    image: {
      type: String,
      required: [true, 'Post image is required'],
      trim: true,
    },
    posterUrl: {
      type: String,
      default: '',
      trim: true,
    },
    backdropColor: {
      type: String,
      default: '#141416',
      trim: true,
    },
    mediaType: {
      type: String,
      enum: ['image', 'video'],
      default: 'image',
      required: true,
    },
    title: {
      type: String,
      default: '',
      maxlength: [100, 'Title cannot exceed 100 characters'],
      trim: true,
    },
    caption: {
      type: String,
      default: '',
      maxlength: [2200, 'Caption cannot exceed 2200 characters'],
      trim: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

const Post = mongoose.model<IPost>('Post', postSchema);
export default Post;




