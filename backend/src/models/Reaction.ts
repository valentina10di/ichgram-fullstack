import mongoose, { Document, Schema } from "mongoose";

export type TargetType = "post" | "comment" | "message";

export interface IReaction extends Document {
  user: mongoose.Types.ObjectId;
  targetType: TargetType;
  targetId: mongoose.Types.ObjectId;
  emoji: string;
  createdAt: Date;
}

const reactionSchema = new Schema<IReaction>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User reference is required"],
    },
    targetType: {
      type: String,
      enum: {
        values: ["post", "comment", "message"],
        message: "Invalid target type for reaction",
      },
      required: [true, "Target type is required"],
    },
    targetId: {
      type: Schema.Types.ObjectId,
      required: [true, "Target ID is required"],
    },
    emoji: {
      type: String,
      required: [true, "Emoji is required"],
      trim: true,
      maxlength: [10, "Emoji string is too long"], 
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

reactionSchema.index(
  {
    user: 1,
    targetType: 1,
    targetId: 1,
    emoji: 1,
  },
  { unique: true },
);

const Reaction = mongoose.model<IReaction>("Reaction", reactionSchema);
export default Reaction;
