type TokenSyncHandler = (token: string | null) => void;

let syncHandler: TokenSyncHandler | null = null;

export const registerTokenSyncHandler = (handler: TokenSyncHandler): void => {
  syncHandler = handler;
};

export const syncAuthToken = (token: string | null): void => {
  if (syncHandler) {
    syncHandler(token);
  }
};