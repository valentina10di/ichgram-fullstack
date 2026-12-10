import mongoose, { Document, Schema } from 'mongoose';
import { PostMediaType } from './Post.js';

export interface IExplore extends Document {
  viewer: mongoose.Types.ObjectId;
  post: mongoose.Types.ObjectId;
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

const exploreSchema = new Schema<IExplore>(
  {
    viewer: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    post: {
      type: Schema.Types.ObjectId,
      ref: 'Post',
      required: true,
      index: true,
    },
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    image: {
      type: String,
      required: true,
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
      maxlength: 100,
      trim: true,
    },
    caption: {
      type: String,
      default: '',
      maxlength: 2200,
      trim: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

exploreSchema.index({ viewer: 1, post: 1 }, { unique: true });

const Explore = mongoose.model<IExplore>('Explore', exploreSchema);
export default Explore;



