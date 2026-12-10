// src/utils/dates.ts
export const computeIsEdited = (createdAt?: Date, updatedAt?: Date): boolean => {
  if (!createdAt || !updatedAt) {
    return false;
  }
  return new Date(updatedAt).getTime() - new Date(createdAt).getTime() > 1000;
};