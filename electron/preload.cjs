const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('vyaparDesktop', {
  isDesktop: true,
  platform: process.platform,
});
