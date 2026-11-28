import type { CapacitorConfig } from '@capacitor/cli';

// Capacitor 核心配置：应用 ID、中文显示名与 Web 构建产物目录
const config: CapacitorConfig = {
  appId: 'com.xunji.photomap',
  appName: '寻迹',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    allowsLinkPreview: false,
    scrollEnabled: true,
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
