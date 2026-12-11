export const IPC_CHANNELS = {
  PICK_DIRECTORY: 'dialog:pickDirectory',
  OPEN_EXTERNAL: 'shell:openExternal',
  GET_SERVER_INFO: 'app:getServerInfo',
  RESTART_SIDECAR: 'app:restartSidecar',
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE: 'window:maximize',
  WINDOW_CLOSE: 'window:close',
} as const
